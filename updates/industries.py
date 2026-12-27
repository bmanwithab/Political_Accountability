"""Sort campaign committees and employers into industries by one published set of rules.

The FEC does not say which industry a committee belongs to. It gives the committee's name, the
organization behind it, and whether that is a company, union, trade group and so on. These rules
read only those fields, never the official who got the money. The first rule that matches wins.
Anything no rule recognizes is reported as "unsorted", so gaps stay visible.

When adding a rule, use the name an organization files under, and add both sides of a policy
debate to the same group. Then add a line to tools/test_updates.py. Labels are in moneyvotes.js.
"""

import re

# Tried first, because these names also contain words that belong to an industry.
FIRST = [
    ("labor", r"afl cio|teamsters|laborers international|brotherhood|(steel|auto|mine|communications|postal|transit|transport|electrical|food and commercial|sheet metal|iron|service employees|government) ?workers (union|of|international|america)|seiu|afscme|\bafge\b|\bibew\b|\buaw\b|unite here|letter carriers|fire ?fighters|air line pilots|air traffic controllers|operating engineers|plumbers and pipefitters|carpenters and joiners|federation of teachers|national education association|treasury employees|flight attendants|longshore|machinists"),
    ("guns", r"rifle association|\bnra\b|gun owners|gun rights|safari club|shooting sports|giffords|everytown|brady (pac|campaign|united|center)|gun (safety|violence)"),
    ("abortion", r"planned parenthood|right to life|pro life|pro choice|susan b anthony|sba list|\bnaral\b|reproductive|emilys list"),
    ("environment", r"conservation voters|sierra club|natural resources defense|environmental defense|environment america|climate (action|hawks)|clean energy for america|defenders of wildlife"),
    ("foreign", r"\baipac\b|israel|j ?street ?pac|\bnorpac\b|armenian|cuba democracy|us india|hellenic|foreign policy"),
    ("education", r"institute of technology|technical college"),
]  # fmt: skip

INDUSTRIES = [
    ("health", r"health|medic|hospital(?!ity)|physician|doctor|surgeon|surgical|surgery|dental|dentist|orthodont|nurs(e|es|ing)\b|pharma|pharmac|\bdrug|biotech|radiolog|anesthes|cardiolog|cardiovascular|dermatolog|oncolog|ophthalmolog|optometr|urolog|gastroenterolog|pathologist|psychiatr|psycholog|podiatr|chiropract|orthopa?edic|neurolog|obstetric|gynecolog|pediatric|emergency physicians|physical therap|dialysis|hospice|home care|blue ?cross|unitedhealth|elevance|\banthem\b|centene|humana|\bcigna\b|\baetna\b|\bcvs\b|walgreen|\bpfizer|\bmerck|eli lilly|\blilly\b|abbvie|abbott lab|amgen|johnson and johnson|bristol myers|astrazeneca|glaxo|\bgsk\b|novartis|sanofi|genentech|gilead|\bbayer\b|boehringer|novo nordisk|takeda|\bucb\b|medtronic|boston scientific|\bstryker|\bbaxter\b|becton|mckesson|cardinal health|cencora|amerisource|davita|fresenius|labcorp|quest diagnostics|\bhca\b|tenet health|\bahip\b|kaiser permanente|piedmont healthcare|wellstar|northside hosp"),
    ("defense", r"lockheed|northrop|raytheon|\brtx\b|general dynamics|gulfstream|l3 ?harris|\bboeing|\bbae systems|huntington ingalls|\bleidos|\bsaic\b|science applications international|booz allen|textron|\bhoneywell|rolls royce|general atomics|\bcaci\b|\boshkosh|(national )?defense (industr|systems|contract|technolog|solutions)|aerospace|elbit|anduril|palantir|sierra nevada corp|\bge aerospace|pratt and whitney|mercury systems|aerojet|munitions|shipbuild"),
    ("farm", r"\bfarm|agricultur|agri|\bcrop|cotton|peanut|\bsugar|\bcorn\b|soybean|wheat|\brice\b|\bmilk\b|dairy|cattle|beef|\bpork\b|poultry|chicken|\begg\b|\bmeat\b|\bfood|grocer|fruit|vegetable|potato|pecan|blueberr|\bnursery|landscape|horticultur|forest|timber|lumber|\bpaper\b|\bwood\b|fertilizer|\bseed\b|crop ?life|\bdeere\b|\bagco\b|cargill|archer daniels|\badm\b|\bbunge\b|\btyson\b|pilgrims pride|corteva|\bsyngenta|coca ?cola|pepsi|beverage|bottler|\bbeer|brewer|\bwine\b|spirits|anheuser|molson|diageo|tobacco|altria|reynolds american|\brai services|philip morris|vapor|general mills|kellogg|kraft|\bnestle|\bmars inc|land o ?lakes|georgia pacific|weyerhaeuser|international paper|rayonier|westrock|veterinar"),
    ("transport", r"air ?lines?\b|\bairport|aviation|aircraft owners|railroad|railway|\brail\b|\bcsx\b|norfolk southern|union pacific|\bbnsf\b|truck|\bfreight|logistics|\bups\b|united parcel|fedex|federal express|\bdelta air|automobile dealers|auto dealers|automotive|\bauto care|general motors|ford motor|stellantis|toyota|\bhonda\b|hyundai|\bkia\b|nissan|\bvolkswagen|mercedes|\brivian|\btesla\b|\buber\b|\blyft\b|shipping|maritime|\bboat|marine manufacturers|port authority|school bus|\bbus association|motorcoach|transportation|rental car|enterprise holdings"),
    ("energy", r"energy|electric coop|rural electric|electric membership|edison|southern company|georgia power|duke energy|nextera|dominion|\bexelon|entergy|\baep\b|\bfirstenergy|\butilit|\bnuclear|\bsolar\b|\bwind\b|petroleum|\boil\b|natural gas|\bgas association|southern gas|propane|pipeline|exxon|chevron|conocophillips|\bbp corp|\bshell\b|marathon petroleum|valero|phillips 66|occidental|halliburton|\bkoch\b|kochpac|williams companies|kinder morgan|\bcoal\b|\bmining|minerals|\bwater companies|\bethanol|biofuel|renewable|national grid|oglethorpe power"),
    ("housing", r"real estate|realtor|home ?builders|\bhousing|apartment|multifamily|mortgage bankers|\bnareit\b|building owners|\bbuilders|contractors|construction|concrete|cement|\baggregates|stone sand|asphalt|road and transportation builders|architect|engineering compan|title association|roofing|\bplumbing|air conditioning|\belevator|vulcan materials|martin marietta|\bcaterpillar|equipment manufacturers|manufactured hous|property management|self storage|land title"),
    ("finance", r"\bbank|banc|credit union|financ|capital (markets|management|group|partners|advisors)|investment|investor|securities|\bequity\b|venture|insur|reinsur|underwrit|\blife and annuity|annuity|\baflac|state farm|allstate|\bgeico|nationwide mutual|liberty mutual|massachusetts mutual|massmutual|new york life|northwestern mutual|prudential|metlife|\bprimerica|mutual of omaha|\btravelers|\bchubb|\busaa\b|zurich|transamerica|voya|\bcpa\b|certified public|accountant|accounting|deloitte|ernst and young|\bey\b|kpmg|pricewaterhouse|\bpwc\b|grant thornton|jpmorgan|goldman|morgan stanley|citigroup|wells fargo|truist|\bsynovus|\bregions\b|\bpnc\b|american express|\bvisa\b|mastercard|capital one|discover fin|\bsynchrony|equifax|transunion|experian|\bfiserv|global payments|\bintercontinental exchange|nasdaq|\bcme group|fidelity|\bblackrock|blackstone|\bapollo\b|\bkkr\b|carlyle|vanguard|charles schwab|coinbase|crypto|blockchain|digital asset|payday|consumer credit|\bloan|\blend(er|ing)|\bcollectors|pawn"),
    ("tech", r"telecom|\bat and t\b|\batt\b|verizon|t mobile|comcast|\bcox (enterprises|communications)|charter communications|lumen\b|centurylink|\bcable|internet|broadband|wireless|\bctia\b|broadcast|\bmedia\b|entertainment|motion picture|recording industry|\bmusic\b|walt disney|\bdisney|nbcuniversal|paramount|\bfox corp|newspaper|publisher|\bsoftware|technolog|microsoft|google|alphabet|\bamazon|\bapple\b|\bmeta platforms|facebook|\boracle|\bibm\b|international business machines|\bintel\b|qualcomm|nvidia|micron\b|semiconductor|\bcisco|dell\b|hewlett|\bhp inc|salesforce|\badobe|\bsap america|accenture|\bcapgemini|cognizant|motorola|ericsson|\bnokia|corning|satellite|spacex|space exploration|\bcyber|computer|\bdata\b|electronic|\bncr\b|deutsche telekom|\bopenai|anthropic|videogame|entertainment software"),
    ("education", r"universit|college|\bschool|education|\bemory\b|georgia tech|georgia state univ|student|teacher|academy of learning"),
    ("law", r"\bllp\b|law (firm|offices?|group)|attorney|\btrial lawyers|association for justice|\blawyers|\blegal\b|holland and knight|\balston and bird|king and spalding|dentons|troutman|greenberg traurig|\bakin gump|squire patton|\bdla piper|\bk and l gates|\bnelson mullins|\bcozen|\blobby"),
    ("business", r"home depot|\blowes\b|walmart|wal mart|target corp|costco|kroger|publix|\bbest buy|\bmacys|dollar general|\bretail|wholesale|distributors|franchis|restaurant|\bmcdonalds|chick fil a|\bwaffle house|\byum brands|darden|inspire brands|hotel|lodging|marriott|hilton|intercontinental hotels|resort|\btravel|tourism|casino|gaming|convenience stores|vending|\bnacs\b|manufactur|chamber of commerce|independent business|\bnfib\b|small business|business roundtable|chemi(cal|stry)|\bdow\b|dupont|\bbasf\b|3m company|\b3m\b|procter and gamble|kimberly clark|colgate|general electric|\bsiemens|emerson electric|eastman|\bshaw industries|mohawk industries|carpet|textile|apparel|\bmilliken|\bwhirlpool|steel|nucor|aluminum|novelis|plastics|glass|packaging|staffing|cintas|waste management|republic services|recycl|security services|funeral|\bindustries\b"),
]  # fmt: skip

RULES = [(k, re.compile(rf"\b(?:{r})")) for k, r in FIRST + INDUSTRIES]


def clean(text):
    text = str(text or "").lower().replace("'", "").replace("’", "").replace("&", " and ")
    return " ".join(re.sub(r"[^a-z0-9]+", " ", text).split())


def by_name(*names):
    """The group for an organization, from its name alone. Tries each name in turn."""
    for name in map(clean, names):
        if name and name != "none":
            for key, rule in RULES:
                if rule.search(name):
                    return key
    return "unsorted"


def committee(name, org="", kind="", role="", org_type=""):
    """The group for an FEC committee. The last three are the FEC's own type, designation and organization codes."""
    if kind in ("H", "S", "P", "X", "Y", "Z") or role in ("A", "P", "D", "J"):
        return "politics"  # candidates, parties, leadership committees and joint fundraisers
    if org_type == "L":
        return "labor"
    # The organization behind a committee says more than the committee's own name.
    return by_name(org, name)


def group(rows):
    """[(group, dollars, detail), ...] to {group: [dollars, how many, largest five details]}."""
    out = {}
    for key, dollars, detail in sorted(rows, key=lambda r: (-r[1], str(r[2]))):
        got = out.setdefault(key, [0, 0, []])
        got[0] += dollars
        got[1] += 1
        if len(got[2]) < 5:
            got[2].append(detail)
    return {k: [round(t), n, top] for k, (t, n, top) in out.items()}
