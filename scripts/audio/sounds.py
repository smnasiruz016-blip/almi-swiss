# WHAT SOUNDS THE SAME IN GERMAN (used by ear-check.py and short-clips.py).
# Compare rule (ours, stated once): capitals and punctuation do not count; a number in digits is the number in words; a letter is its name (B = be);
# ss and ß are one sound; German joins words (Straßenbahn), so where the border between two words is written does not count. Pairs with the same
# sound are listed in SAME. What CAN be heard counts: den / dem, ein / eine, schon / schön, Kuchen / Küche. There is no "nearly right".
import re
import unicodedata

LANG = "de"
LEAD = "Hören Sie und wiederholen Sie."
# The names help with a sentence; one word alone gets LEAD instead (names do harm there: measured in the French course).
NAMES = "Deutsch in Thun in der Schweiz. Hina Qureshi, Imran, Ayaan, Youssef Mansour, Mariam, Nour, Frau Brunner, Herr Gerber, Frau Zbinden, Lahore, Rawalpindi, Kairo, Bern, Franken, Rappen."
ONES = "null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn".split()
TENS = "_ _ zwanzig dreißig vierzig fünfzig sechzig siebzig achtzig neunzig".split()
LETTERS = dict(zip("abcdefghijklmnopqrstuvwxyzäöüß", "a be ce de e ef ge ha i jot ka el em en o pe ku er es te u vau we ix ypsilon zet ä ö ü eszett".split()))
LETTERS_ALSO = {"eff": "ef", "ell": "el", "emm": "em", "enn": "en", "err": "er", "ess": "es", "zett": "zet", "zeh": "ce", "cee": "ce", "tsee": "ce", "bee": "be", "dee": "de", "gee": "ge", "haa": "ha", "hah": "ha", "kah": "ka", "pee": "pe", "kuh": "ku", "tee": "te", "weh": "we", "iks": "ix", "ie": "i", "ah": "a", "eh": "e", "oh": "o", "uh": "u", "äh": "ä", "öh": "ö", "üh": "ü", "esszett": "eszett", "yps": "ypsilon", "jott": "jot", "fau": "vau"}
SAME = ["das dass", "seid seit", "man mann", "mehr meer", "viel fiel", "isst ist", "stadt statt", "war wahr", "wird wirt", "lehrer leerer", "ayesha aisha aischa aysha aiesha ayescha ajescha aicha", "bilal billal bilahl", "malik mallik", "haddad hadad hadda", "lena lehna", "sara sarah", "hamza hamsa",
        "qureshi kureshi koreshi kureschi koreschi qureschi quraishi", "hina hinna", "imran imraan", "ayaan ayan ajan", "youssef yussef jussef yousef yusuf jusuf joussef josef", "mansour mansur mansoor", "mariam maryam marjam", "nour nur noor", "zbinden sbinden binden", "gerber gärber", "brunner bruner", "rawalpindi ravalpindi", "kairo cairo", "grüezi grüezzi grüetzi grüessi grüezi", "merci mersi", "billett billet", "velo welo", "poulet pouletti", "franken frankens", "tram tramm", "lahore lahor", "hallo halo", "halal hallal", "tschüss tschüß tschüs", "okay ok", "euro euros", "foto photo", "fotos photos", "handy händy", "ihr ier", "wieder wider", "wiedersehen widersehen", "ihn ihnn", "tee thee", "bäckerei beckerei", "herr her", "bei bye", "dr doktor"]


def number(n):
    if n < 20:
        return ONES[n]
    if n < 100:
        t, u = divmod(n, 10)
        return ("" if u == 0 else ("ein" if u == 1 else ONES[u]) + "und") + TENS[t]
    if n < 1000:
        h, r = divmod(n, 100)
        return ("" if h == 1 else ONES[h]) + "hundert" + ("" if r == 0 else number(r))
    if n < 10000:
        k, r = divmod(n, 1000)
        return ("" if k == 1 else ONES[k]) + "tausend" + ("" if r == 0 else number(r))
    return " ".join(ONES[int(d)] for d in str(n))


def sound(w):
    return w.replace("ß", "ss")


CLASS = {}
for group in SAME:
    g = [sound(w) for w in group.split()]
    for w in g:
        CLASS[w] = g[0]


def words(s, digits="number", letters=False):
    """what is heard, as a list of sounds-alike classes"""
    s = unicodedata.normalize("NFC", s).replace("’", "'").replace("\u00a0", " ")
    if letters:  # M, A, L, I, K → the listener writes MALIK
        s = re.sub(r"\b[A-ZÄÖÜ]{2,}\b", lambda m: " ".join(m[0]), s)
        s = re.sub(r"\bes[ -]?z(?:ett?)?\b|\bs z\b|\bscharfes s\b", "eszett", s.lower())
    s = s.lower()
    # Swiss money: 5.50 Franken, CHF 5.50, Fr. 5.50 = fünf Franken fünfzig
    s = re.sub(r"(?:\bchf|\bfr\.) ?(\d+(?:[.,]\d\d)?)", r"\1 franken", s)
    s = re.sub(r"(\d+)[.,](\d\d) ?(?:franken\b|chf\b|fr\b\.?)", lambda m: m[1] + " franken" + ("" if m[2] == "00" else " " + m[2]), s)
    # a time in digits is read as it stands: 9.30 Uhr = neun Uhr dreißig. "halb zehn" must be heard as words
    s = re.sub(r"\b(\d{1,2})[:.](\d\d) ?(?:uhr)?\b", lambda m: ("ein" if int(m[1]) == 1 else number(int(m[1]))) + " uhr" + ("" if m[2] == "00" else " " + number(int(m[2]))), s)
    s = re.sub(r"\b1 (?=uhr|euro|kilo)", "ein ", s)
    s = re.sub(r"(\d+),(\d\d) ?(?:€|euro)", r"\1 euro \2", re.sub(r"(\d+) ?€", r"\1 euro", s))
    s = re.sub(r"(\d+) ?kg\b", r"\1 kilo", re.sub(r"(\d+) ?%", r"\1 prozent", s))
    s = re.sub(r"(?<=\d)[ .](?=\d{3}\b)", "", s)
    if digits in ("te", "ten"):  # 3. Mai = der dritte / am dritten Mai
        first = {1: "ers", 3: "drit", 7: "sieb", 8: "ach"}
        s = re.sub(r"\b(\d{1,2})\.(?= )", lambda m: (first.get(int(m[1]), number(int(m[1])) + ("s" if int(m[1]) >= 20 else ""))) + digits, s)
    s = re.sub(r"\d+", (lambda m: " " + " ".join(ONES[int(d)] for d in m[0]) + " ") if digits == "digits" else (lambda m: " " + number(int(m[0])) + " "), s)
    s = re.sub(r"\beinhundert", "hundert", re.sub(r"\beintausend", "tausend", s))
    out = []
    for w in re.findall(r"[a-zäöüß]+", s):
        if letters:
            w = LETTERS.get(w, w)
            w = LETTERS_ALSO.get(w, w)
        w = sound(w)
        out.append(CLASS.get(w, w))
    return out


def same(want, heard, voice=""):
    a = words(want)
    for how in ("number", "digits", "te", "ten"):
        b = words(heard, how)
        if a == b or "".join(a) == "".join(b):  # Straßen Bahn = Straßenbahn
            return True
    spelled = re.search(r"\b[A-ZÄÖÜ][-,.] ?[A-ZÄÖÜ]\b", want)
    if words(want, letters=True) == words(heard, letters=True) and (spelled or len(want.strip(" .!?")) == 1):
        return True
    # letters said one by one may be written as one word: M, A, L, I, K → MALIK
    if spelled:
        raw = lambda s: re.sub(r"[^a-zäöüß]", "", s.lower())
        return raw(want) == raw(heard)
    return False


RULES = [  # want, heard, is it the same sound?
    ("Ich heisse Hina.", "Ich heiße Hinna.", True), ("Frau Qureshi", "Frau Kureshi", True), ("zwanzig Franken", "20 Franken", True), ("vier Franken neunzig", "4.90 Fr.", True), ("vier Franken neunzig", "4.80 Fr.", False), ("Zehn Eier kosten vier Franken neunzig.", "10 Eier kosten 9.40 Fr.", False), ("fünf Franken fünfzig", "5,50 Franken", True), ("fünf Franken fünfzig", "5.50 Franken", True), ("fünf Franken fünfzig", "CHF 5.50", True), ("fünf Franken fünfzig", "5,15 Franken", False), ("zwanzig Franken", "20 Rappen", False), ("Youssef", "Josef", True), ("Hina", "Nina", False), ("das Tram", "der Traum", False), ("parkieren", "parken", False),
    ("Ich heiße Ayesha.", "Ich heisse Aisha.", True), ("Wie heißen Sie?", "wie heißen sie", True), ("die Straßenbahn", "Die Straßen Bahn.", True), ("achtunddreißig", "38", True), ("einundzwanzig Euro", "21 €", True), ("Es ist neun Uhr dreißig.", "Es ist 9.30 Uhr.", True), ("neunzehn Euro neunundneunzig", "19,99 €", True),
    ("Heute ist der dritte Mai.", "Heute ist der 3. Mai.", True), ("am zwanzigsten Oktober", "am 20. Oktober", True), ("am zwanzigsten Oktober", "Am zwanzigsten Oktober.", True), ("M, A, L, I, K.", "MALIK", True), ("M, A, L, I, K.", "M-A-L-I-K", True), ("ß", "Eszett.", True), ("ß", "Es-Zett", True), ("ß", "SZ", True), ("ß", "Es z.", True), ("ß", "Z", False), ("ß", "S", False), ("bei", "Bye!", True), ("bei", "Mai", False), ("B", "Be.", True), ("hundert", "100", True), ("tausend", "1000", True), ("Tschüss!", "Tschüß.", True), ("der Mann", "der Man", True), ("das Foto", "das Photo", True), ("eins", "1", True),
    ("die Küche", "die Kuchen", False), ("schön", "schon", False), ("der Kuchen", "die Kuchen", False), ("Mir tut der Kopf weh.", "Mir tut der Kopf", False), ("Ich habe einen Bruder.", "Ich habe ein Bruder.", False), ("halb drei", "3.30", False), ("halb drei", "halb zwei", False), ("dreizehn", "dreißig", False), ("vierzehn", "vierzig", False), ("Ich kann", "Ich kam", False), ("mein", "dein", False),
    ("die Ärztin", "die Arzt in", False), ("Ihr", "er", False), ("W", "V", False), ("D", "T", False), ("Omar", "Oma", False), ("Ja, bitte.", "Ja, bitte sehr.", False), ("der Fuß", "der Fluss", False), ("zahlen", "zählen", False), ("der", "die", False), ("heute", "Leute", False), ("siebzehn", "siebzig", False), ("Er", "R", False),
]
