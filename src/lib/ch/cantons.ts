// RR-485 · what each canton publishes about the language level and the knowledge test for ordinary naturalisation.
// Official pages only, each read on CHECKED_ON. Where a page does not say something, the field says so or is left out:
// nothing here is an estimate. A canton that is not in CANTONS was not read, and the page says exactly that.
export const CHECKED_ON = "18 December 2026";
export const FIDE_MAX = "fide tests levels A1 to B1 only.";

export interface Source { label: string; url: string }
export interface CantonFact {
  code: string;
  name: string;
  /** absent = the page read states no level */
  oral?: "B1" | "B2";
  written?: "A2" | "B1";
  levelNote?: string;
  fide: string;
  fideEnough: boolean | null;
  civics: string;
  sources: Source[];
}

const HANDBOOK: Source = { label: "fide Test Handbook, May 2026", url: "https://fide-info.ch/doc/3151/fide_Test_Handbuch_D.pdf" };
export const FEDERAL_SOURCE: Source = { label: "fide, language skills in residence, settlement and citizenship law (checked 25 December 2026)", url: "https://fide-info.ch/doc/707/fideEN_LanguageSkills.pdf" };
export const HANDBOOK_SOURCE = HANDBOOK;
const NO_B2 = "No, not for the spoken level. fide stops at B1, so it cannot show B2. You need a recognised certificate at B2.";

export const CANTONS: CantonFact[] = [
  { code: "AG", name: "Aargau", oral: "B1", written: "A2", fideEnough: null, fide: "The canton's leaflet does not name the certificates it accepts. Ask before you book a test.", civics: "Yes, a test run by your commune, passed before you apply (from age 16): 45 questions in 40 minutes, at least 34 right, CHF 50. You can repeat it after two months. The certificate may be at most 6 months old when you apply.", sources: [{ label: "Canton Aargau, leaflet on ordinary naturalisation (17 December 2024)", url: "https://www.ag.ch/media/kanton-aargau/dvi/dokumente/arp/buergerrecht-und-personenstand/einbuergerungen/merkblatt.pdf" }, { label: "Canton Aargau, how the test runs (1 July 2022)", url: "https://www.ag.ch/media/kanton-aargau/dvi/dokumente/arp/buergerrecht-und-personenstand/einbuergerungen/handbuch-ordentliche-einbuergerungen/handbuch-anhang-2-hinweise-testablauf.pdf" }] },
  { code: "BS", name: "Basel-Stadt", oral: "B1", written: "A2", fideEnough: true, fide: "Yes. The canton names telc, the Goethe-Institut, ÖSD and fide. A course confirmation is not accepted.", civics: "The page asks you to know the way of life and the public institutions. It does not describe a test.", sources: [{ label: "Canton Basel-Stadt, naturalisation", url: "https://www.bs.ch/themen/persoenliches-und-wohnen/einbuergerungen/ich-moechte-mich-einbuergern-lassen-generelle-informationen" }] },
  { code: "BE", name: "Bern", oral: "B1", written: "A2", levelNote: "as stated by the commune of Konolfingen (June 2026)", fideEnough: null, fide: "A certificate from SEM's list of recognised certificates. Check with your commune that yours is on it.", civics: "Yes, from age 16. According to communes: 48 questions in 90 minutes, 60% to pass, taken at a school the commune names. You can repeat it, and a passed test does not expire.", sources: [{ label: "Commune of Konolfingen, ordinary naturalisation (June 2026)", url: "https://www.konolfingen.ch/files/Verwaltung/ES/Info-ordentliche-Einbuergerung-Version-Juni-2026.pdf" }, { label: "City of Bern, leaflet on the naturalisation test", url: "https://www.bern.ch/themen/auslanderinnen-und-auslander/einburgerung/ordentliche-einbuergerung/downloads/merkblatt-zum-einburgerungstest-neu.pdf" }] },
  { code: "NW", name: "Nidwalden", oral: "B2", written: "B1", levelNote: "read on 2 January 2027; the leaflet also asks for B2 in reading", fideEnough: false, fide: NO_B2, civics: "We have not checked this for Nidwalden. Ask your commune.", sources: [{ label: "Canton Nidwalden, leaflet on naturalisation (1 January 2026)", url: "https://www.nw.ch/_docn/438677/Merkblatt_f%C3%BCr_die_Einb%C3%BCrgerung_von_Ausl%C3%A4nderinnen_und_Ausl%C3%A4ndern_im_Kanton_Nidwalden.pdf" }, HANDBOOK] },
  { code: "SZ", name: "Schwyz", oral: "B2", written: "B1", fideEnough: false, fide: NO_B2, civics: "Your knowledge is checked in an interview or with a test, at your own cost. The page does not publish the format.", sources: [{ label: "Canton Schwyz, ordinary naturalisation", url: "https://www.sz.ch/verwaltung/departement-des-innern/departementssekretariat/buergerrecht/ordentliche-einbuergerungen.html/8756-8758-8802-9316-9472-9477-9487" }, HANDBOOK] },
  { code: "SO", name: "Solothurn", oral: "B2", written: "A2", levelNote: "from 1 January 2026", fideEnough: false, fide: NO_B2, civics: "We have not checked this for Solothurn. Ask your commune.", sources: [{ label: "Canton Solothurn, proof of language from 1 January 2026", url: "https://so.ch/verwaltung/volkswirtschaftsdepartement/amt-fuer-gemeinden/buergerrecht/sprachnachweis-ab-01012026/" }, HANDBOOK] },
  { code: "TG", name: "Thurgau", oral: "B2", written: "B1", levelNote: "from a study made for SEM, with data of 2023; we could not open the canton's own page, so ask the canton", fideEnough: false, fide: NO_B2, civics: "We have not checked this for Thurgau. Ask your commune.", sources: [{ label: "Study on naturalisation for SEM (January 2025), page 10", url: "https://www.sem.admin.ch/dam/de/sd-web/xsoyOClI5lEN/studie-bass-einbuergerung.pdf" }, HANDBOOK] },
  { code: "VD", name: "Vaud", fideEnough: null, levelNote: "The page we read states no language level. The federal minimum is the floor; ask the canton for its own rule.", fide: "Not stated on the page we read. Ask the canton.", civics: "Yes, a test run by the commune you live in, on history, geography, politics and society. The canton publishes 160 practice questions, with a practice mode of 48 random questions in one hour. The page does not clearly state the pass mark of the real test.", sources: [{ label: "Canton Vaud, knowledge test", url: "https://www.vd.ch/population/population-etrangere/naturalisation/demande-de-naturalisation-ordinaire/test-de-connaissances" }] },
  { code: "ZG", name: "Zug", oral: "B2", written: "B1", levelNote: "read on 2 January 2027", fideEnough: false, fide: NO_B2, civics: "We have not checked this for Zug. Ask your commune.", sources: [{ label: "Canton Zug, ordinary naturalisation", url: "https://zg.ch/de/migration-integration/einbuergerung/ordentliche-einbuergerung" }, HANDBOOK] },
  { code: "ZH", name: "Zurich", oral: "B1", written: "A2", fideEnough: true, fide: "Yes. The canton names fide among its examples, with its own cantonal German test, telc, Goethe and ÖSD.", civics: "Yes, the basic knowledge test (Grundkenntnistest) on the geography, politics and history of Switzerland, the canton and the commune. The canton publishes a practice test and the full list of questions. The page does not state the number of questions in a test, the time or the pass mark.", sources: [{ label: "Canton Zurich, cantonal German test", url: "https://www.zh.ch/de/migration-integration/einbuergerung/kantonaler-deutschtest.html" }, { label: "Canton Zurich, basic knowledge test", url: "https://www.zh.ch/de/migration-integration/einbuergerung/grundkenntnistest.html" }] },
];

/** The other cantons: we have not read their pages, so the checker shows only the federal minimum for them. */
export const UNREAD_CANTONS = ["Appenzell Ausserrhoden", "Appenzell Innerrhoden", "Basel-Landschaft", "Fribourg", "Geneva", "Glarus", "Graubünden", "Jura", "Lucerne", "Neuchâtel", "Obwalden", "Schaffhausen", "St. Gallen", "Ticino", "Uri", "Valais"];

/** The owner's approved wording (RR-485 copy fixes), used wherever the levels are explained. */
export const LEVELS_LINE =
  "The federal rules ask for more in speaking than in writing. For an ordinary C permit it is A2 spoken and A1 written; for an early C permit it is B1 spoken and A1 written, two levels apart; for federal naturalisation it is B1 spoken and A2 written. Some cantons ask for more: Solothurn, for example, requires B2 spoken and A2 written for naturalisation from 1 January 2026, and a canton can ask for the same level in both.";
export const TWO_LEVELS_LINE =
  "The real fide test gives you two levels, not four. Your oral level combines speaking (two thirds) and listening (one third). Your written level combines the reading and writing tasks. The fide language passport shows these two levels. AlmiSwiss also shows a band for each skill so you know what to practise, and our full mock exams then combine them the same way fide does.";
export const FIDE_ENDS_LINE =
  "fide tests levels A1 to B1 only. If your canton asks for B2 spoken (Nidwalden, Schwyz, Solothurn, Thurgau and Zug do for naturalisation), a fide passport cannot prove it. You will need a recognised certificate at B2, so check your canton's list before you book a test.";
