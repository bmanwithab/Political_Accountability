/* Written for the bill pages. Read the rules in AGENTS.md before adding to this file.
   Each key is a session and a bill number, because numbers restart every two years.
   who    Who the bill reaches, from the official title and abstract. Written by AI.
   what   Plain summary for bills that tools/explanations.json does not cover. Written by AI.
   cost   Official estimate only: [text, publisher, address].
   sides  Exact words of supporters and opponents, the same number from each: [words, speaker, role, publisher, date, address]. */
const wabe = "https://www.wabe.org/";
const billPages = {
  "2025-2026|SB 68": {
    who: "People and businesses on either side of a lawsuit over an injury or damage, and their lawyers and insurers.",
    sides: {
      for: [
        ["But I can guarantee you they will go up if we don’t do something about it.", "John King", "Insurance Commissioner, Republican, on insurance rates", "WABE", "2025-03-20", wabe + "kemps-bill-to-curb-civil-lawsuits-in-georgia-is-facing-a-key-vote-heres-what-it-does/"],
        ["This bill ensures that once a plaintiff starts a case, it simply gets resolved.", "John Kennedy", "Senate President Pro Tempore, Republican, on limits to dropping and refiling a case", "WABE", "2025-03-20", wabe + "kemps-bill-to-curb-civil-lawsuits-in-georgia-is-facing-a-key-vote-heres-what-it-does/"],
      ],
      against: [
        ["There is no correlation between the enactment of tort reform and insurance rates.", "Joanne Doroshow", "Executive director, Americans for Insurance Reform", "WABE", "2025-03-20", wabe + "kemps-bill-to-curb-civil-lawsuits-in-georgia-is-facing-a-key-vote-heres-what-it-does/"],
        ["This is an attack on the very fundamental premise that makes this country what it is.", "Tanya Miller", "State representative, Democratic", "WABE", "2025-03-20", wabe + "kemps-bill-to-curb-civil-lawsuits-in-georgia-is-facing-a-key-vote-heres-what-it-does/"],
      ],
    },
  },
  "2025-2026|HB 111": {
    who: "Anyone who pays Georgia income tax. Corporations are included too, because state law ties their rate to the personal rate. It also reaches everyone who uses services the state budget pays for.",
    cost: ["The state would collect about $869 million less in the budget year that began July 2025, and $725 million to $828 million less in each of the next four years. The estimate was made in February 2025, before the bill passed.", "Governor’s Office of Planning and Budget, fiscal note for HB 111", "https://opb.georgia.gov/document/fiscal-notes-2025/lc-59-0028-ec/download"],
    sides: {
      for: [["We’re putting money back in the hands of Georgians, which this bill, HB 111, does.", "Bo Hatchett", "State senator, Republican, who carried the bill in the Senate", "WABE", "2025-03-21", wabe + "georgia-legislature-passes-income-tax-cut-rebate-and-military-exemption/"]],
      against: [["This legislation will cost $748 million. Only 33% of it will go to 80% of Georgians; 67% of it will go to the top 20%.", "Elena Parent", "State senator, Democratic", "WABE", "2025-03-21", wabe + "georgia-legislature-passes-income-tax-cut-rebate-and-military-exemption/"]],
    },
  },
  "2025-2026|SB 36": {
    who: "People and groups who say a state or local government action burdens their religious practice, and the governments they would challenge.",
    sides: {
      for: [["Senate Bill 36 simply gives people of all faiths, all faiths, their day in court if they believe the government has overreached.", "Will Wade", "State representative, Republican", "Georgia Recorder via GPB", "2025-04-03", "https://www.gpb.org/news/2025/04/03/long-stalled-religious-freedom-legislation-gets-georgia-gop-blessing"]],
      against: [["To me, the negatives far outweigh any potential benefits.", "Ruwa Romman", "State representative, Democratic", "Georgia Recorder via GPB", "2025-04-03", "https://www.gpb.org/news/2025/04/03/long-stalled-religious-freedom-legislation-gets-georgia-gop-blessing"]],
    },
  },
  "2025-2026|SB 1": {
    what: "Bars students from playing on public school and college sports teams that do not match the sex on their birth certificate. Schools that do not comply can lose state funding and be sued.",
    basis: "news",
    who: "Transgender students, students on girls’ and women’s teams, public schools and colleges, and private schools that compete against them.",
    sides: {
      for: [
        ["It is a narrowly tailored commonsense bill that eliminates the potential for male advantage.", "Josh Bonner", "State representative, Republican", "Capitol Beat", "2025-03-31", "https://capitol-beat.org/2025/03/general-assembly-passes-transgender-sports-bill/"],
        ["This legislation does not target individuals. It targets inequity.", "Chris Erwin", "State representative, Republican", "Capitol Beat", "2025-03-31", "https://capitol-beat.org/2025/03/general-assembly-passes-transgender-sports-bill/"],
      ],
      against: [
        ["It’s a license to harass, bully, and harm.", "Jasmine Clark", "State representative, Democratic", "Capitol Beat", "2025-03-31", "https://capitol-beat.org/2025/03/general-assembly-passes-transgender-sports-bill/"],
        ["This is not about fairness. This is not about safety. This is about politics.", "Karla Drenner", "State representative, Democratic", "Capitol Beat", "2025-03-31", "https://capitol-beat.org/2025/03/general-assembly-passes-transgender-sports-bill/"],
      ],
    },
  },
  "2025-2026|SB 443": {
    who: "Anyone who blocks a road, sidewalk or other public passage, including at a protest, and drivers and emergency crews who need to get through.",
    sides: {
      for: [
        ["This bill is not about stifling the right to lawful protest in any way.", "Leesa Hagan", "State representative, Republican", "Capitol Beat via WABE", "2026-03-23", wabe + "georgia-lawmakers-pass-bill-penalizing-protests-that-block-roads/"],
        ["All we’re trying to do is protect the citizens.", "Noel Williams Jr.", "State representative, Republican", "Capitol Beat via WABE", "2026-03-23", wabe + "georgia-lawmakers-pass-bill-penalizing-protests-that-block-roads/"],
      ],
      against: [
        ["It turns a Constitutional right into a financial risk calculation.", "Karla Drenner", "State representative, Democratic", "Capitol Beat via WABE", "2026-03-23", wabe + "georgia-lawmakers-pass-bill-penalizing-protests-that-block-roads/"],
        ["The threat alone is enough to silence them.", "Park Cannon", "State representative, Democratic", "Capitol Beat via WABE", "2026-03-23", wabe + "georgia-lawmakers-pass-bill-penalizing-protests-that-block-roads/"],
      ],
    },
  },
  "2025-2026|HB 1009": {
    what: "Requires local school systems to adopt policies on when students in grades nine through twelve may use phones and other personal devices at school and school events.",
    who: "Public high school students, their parents, and the teachers and principals who enforce the rules.",
    sides: {
      for: [["High school teachers tell us that half of their students are off task for large portions of the day.", "Scott Hilton", "State representative, Republican, who introduced the bill", "WABE", "2026-02-24", wabe + "bill-to-ban-cell-phone-usage-at-high-schools-clears-georgia-state-house/"]],
      against: [["We have a lot of older teachers that do not want to have that confrontation.", "Darryl Adams", "Teacher", "Atlanta News First", "2026-03-11", "https://www.atlantanewsfirst.com/2026/03/12/georgia-bill-would-ban-high-school-cellphone-use-sparking-debate-over-enforcement-safety/"]],
    },
  },
  "2025-2026|SB 34": {
    what: "Would stop electric utilities from putting the cost of serving commercial data centers into the rates other customers pay.",
    who: "Households and small businesses that buy power from a regulated utility, data center companies, and Georgia Power.",
    sides: {
      for: [["We’ve seen our consumer bills go high. We need to get protection for Georgians.", "Chuck Hufstetler", "State senator, Republican, who introduced the bill", "FOX 5 Atlanta", "2026-02-12", "https://www.fox5atlanta.com/news/data-centers-georgia-power-senate-bill-consumer-protections"]],
      against: [["Residential and small business customers will not pay higher bills due to data centers.", "Matthew Kent", "Georgia Power spokesman, who called more rules duplicative", "FOX 5 Atlanta", "2026-02-12", "https://www.fox5atlanta.com/news/data-centers-georgia-power-senate-bill-consumer-protections"]],
    },
  },
  "2025-2026|SB 74": {
    who: "Librarians and library staff, minors who use libraries, and their parents.",
    sides: {
      for: [["This is not a bill to penalize libraries or librarians. It’s a bill designed to protect children.", "Max Burns", "State senator, Republican, who introduced the bill", "WABE", "2025-03-04", wabe + "georgia-senate-passes-bill-removing-legal-protection-for-libraries-providing-explicit-materials-to-minors/"]],
      against: [["This legislation is not about protecting children. It’s much more about censorship, fear and government overreach into our institutions.", "Elena Parent", "State senator, Democratic", "WABE", "2025-03-04", wabe + "georgia-senate-passes-bill-removing-legal-protection-for-libraries-providing-explicit-materials-to-minors/"]],
    },
  },
  "2026-ss|SB 3EX": {
    what: "Moves the deadline to stop counting votes from QR codes on ballots to 2028, sets up a committee to choose standards for new voting equipment, and requires a hand recount in very close top races.",
    basis: "news",
    who: "Georgia voters, county election offices, and companies that sell voting equipment.",
    sides: {
      for: [["It adds confidence to Georgia’s elections.", "Max Burns", "State senator, Republican, who introduced the bill", "GPB", "2026-06-24", "https://www.gpb.org/news/2026/06/24/special-session-ends-lawmakers-postpone-mandated-changes-georgias-election-system"]],
      against: [["Hand counting is actually significantly more error prone and more costly than machine counting.", "Brittany Burns", "Organizer, Black Voters Matter Fund", "WABE", "2026-06-23", wabe + "georgia-ballot-hand-recount-bill-for-top-2-races-amended-to-only-apply-in-close-calls/"]],
    },
  },
};
// Who each summarized 2025–26 measure reaches. AI wrote these from the official titles and abstracts.
for (const [id, who] of Object.entries({
  "SB 33": "People who buy hemp products, and the stores and companies that make, test and sell them.",
  "HB 1247": "People and businesses in a legal dispute with a state agency, and the judges who decide it.",
  "HB 1116": "Property owners, shoppers, county governments and public schools.",
  "HB 328": "Students who get private school scholarships from these organizations, and the taxpayers who donate for a credit.",
  "HB 413": "Farmland owners, people who run mobile sawmills, their neighbors, and local governments.",
  "HB 1396": "Privately funded homeless shelters and outreach groups near schools, parks and child care sites, and the people they serve.",
  "SB 8": "Children accused of an offense, and juvenile court judges.",
  "HB 295": "Property owners, and city and county governments that could have to pay them.",
  "SB 556": "Students who take advanced arts courses and hope to qualify for HOPE or a similar scholarship.",
  "SB 440": "The state Department of Public Health and people who use its services.",
  "SB 513": "Public school students who miss class, their parents, and school staff.",
  "HB 463": "Senior citizens who own a home and volunteer with their local government, and the governments that would collect less tax.",
  "HB 1534": "People with cases in the State Court of Chatham County.",
  "HB 1185": "Shareholders who sue a company, and corporations covered by Georgia law.",
  "SB 175": "Georgia voters, candidates, and local election offices.",
  "SB 552": "Public school students who want to start or join a political club, and their schools.",
  "SB 447": "Builders and landowners who need local permits, and the local governments that issue them.",
  "HB 369": "Owners of vehicles that sell food or drinks along roads, and their customers.",
  "HB 1567": "People who live or own property in Quitman, and Brooks County taxpayers.",
  "SB 179": "Students who change schools, their parents, and both schools.",
  "HB 947": "People who buy food with SNAP benefits, and stores that accept them.",
  "SB 573": "Voters and candidates for county office and district attorney in the counties covered.",
  "SR 668": "Owners of factories, warehouses and data centers, and local governments that tax them.",
  "SB 424": "People who own or want to pay with gold and silver, and businesses that deal with them.",
  "SR 875": "People investigated or charged by a statewide grand jury, and people called to serve on one.",
  "SB 499": "Gun owners, silencer sellers, and police.",
  "HB 1324": "Gun owners, silencer sellers, and police.",
  "SB 568": "Registered voters, people who file voter challenges, and county registrars.",
  "SR 838": "Georgia voters, who would need photo identification, and election offices.",
  "SB 572": "People who use force and say it was self-defense, and people hurt in those cases or their families.",
  "HB 880": "Anyone who pays Georgia income tax, and people who use services the state budget pays for.",
  "HB 717": "Patients seeking psychedelic-assisted therapy, and the clinics that offer it.",
  "HR 1114": "Homeowners who could get this adjustment, and the governments that fund it.",
  "SB 446": "People who donate to scholarship organizations, and the students those groups support.",
  "SR 563": "Registered voters, whose list would be shared, and the Secretary of State.",
  "SB 170": "People without housing, and the agencies and groups that serve them.",
  "SB 204": "People accused of certain felonies, and prosecutors.",
  "HB 516": "County and regional library board members, and people who follow their meetings.",
  "SB 255": "People and agencies called to testify or hand over records to a legislative committee.",
  "HB 397": "Voters in city elections, and the cities that run them.",
  "SB 291": "Drivers who want this license plate.",
  "SB 40": "Scrap metal dealers, people who sell them catalytic converters, and car owners at risk of theft.",
  "SB 214": "People who vote in person, and county election offices.",
  "HB 862": "The Fulton County sheriff and county taxpayers.",
  "SB 212": "Public school students, their parents, and political campaigns.",
  "HB 360": "Owners and developers who restore historic buildings, and state taxpayers.",
  "SB 69": "People whose lawsuits are paid for by outside investors, those companies, and the people they sue.",
  "SB 110": "Children and parents in neglect cases, and child welfare workers.",
  "SB 138": "People who live in newly formed cities, and the counties that serve them now.",
  "SB 139": "People who live or own property near the Mulberry city line.",
  "HB 647": "People who live or own property near the Mulberry city line.",
  "SB 61": "Children aged 13 to 17 accused of the offenses listed, their families, and schools that receive threats.",
  "SB 163": "Gun owners and groups who want to sue over local gun rules, and the governments they would sue.",
  "HB 370": "Property owners in school districts that opted out of the homestead exemption.",
  "HB 314": "Athletic trainers, students training to be one, and the athletes they treat.",
  "SB 151": "People and businesses in the North Fulton cities that would share a development authority.",
  "SB 152": "Children of foster parents who want a scholarship account for private school or other education costs.",
  "HB 36": "Adults who may need a guardian, their families, and the health workers who evaluate them.",
  "SB 47": "People who buy guns and related gear during the tax holiday, the stores that sell them, and governments that collect sales tax.",
  "SR 5": "People and agencies the Senate committee investigates.",
}))
  (billPages["2025-2026|" + id] ??= {}).who ??= who;
// Reviewed attributions from the quoted articles, scoped only to the bill pages above.
const billSpeakers = {
  "Bo Hatchett": "4984", "Chris Erwin": "4965", "Chuck Hufstetler": "838",
  "Elena Parent": "768", "Jasmine Clark": "4953", "John Kennedy": "852",
  "John King": "ga-insurance-commissioner", "Josh Bonner": "4893",
  "Karla Drenner": "95", "Leesa Hagan": "5010", "Max Burns": "4979",
  "Noel Williams Jr.": "4960", "Park Cannon": "4880", "Ruwa Romman": "5039",
  "Scott Hilton": "4899", "Tanya Miller": "5029", "Will Wade": "4988",
};
