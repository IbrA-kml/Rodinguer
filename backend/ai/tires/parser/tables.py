"""Reference tables for tire sidewall markings (ETRTO / ISO 4000 / DOT FMVSS 574)."""

from __future__ import annotations

# Load index -> maximum load per tire in kg (ISO 4000-1 / ETRTO). Covers the
# passenger, SUV and light-truck range.
LOAD_INDEX_KG: dict[int, int] = {
    50: 190, 51: 195, 52: 200, 53: 206, 54: 212, 55: 218, 56: 224, 57: 230,
    58: 236, 59: 243, 60: 250, 61: 257, 62: 265, 63: 272, 64: 280, 65: 290,
    66: 300, 67: 307, 68: 315, 69: 325, 70: 335, 71: 345, 72: 355, 73: 365,
    74: 375, 75: 387, 76: 400, 77: 412, 78: 425, 79: 437, 80: 450, 81: 462,
    82: 475, 83: 487, 84: 500, 85: 515, 86: 530, 87: 545, 88: 560, 89: 580,
    90: 600, 91: 615, 92: 630, 93: 650, 94: 670, 95: 690, 96: 710, 97: 730,
    98: 750, 99: 775, 100: 800, 101: 825, 102: 850, 103: 875, 104: 900,
    105: 925, 106: 950, 107: 975, 108: 1000, 109: 1030, 110: 1060, 111: 1090,
    112: 1120, 113: 1150, 114: 1180, 115: 1215, 116: 1250, 117: 1285,
    118: 1320, 119: 1360, 120: 1400, 121: 1450, 122: 1500, 123: 1550,
    124: 1600, 125: 1650, 126: 1700, 127: 1750, 128: 1800, 129: 1850,
    130: 1900, 131: 1950, 132: 2000, 133: 2060, 134: 2120, 135: 2180,
    136: 2240, 137: 2300, 138: 2360, 139: 2430, 140: 2500, 141: 2575,
    142: 2650, 143: 2725, 144: 2800, 145: 2900, 146: 3000, 147: 3075,
    148: 3150, 149: 3250, 150: 3350,
}

# Speed symbol -> maximum speed in km/h. "(Y)" means above 300 km/h and
# "ZR" in the size means above 240 km/h when no service description exists.
SPEED_RATING_KMH: dict[str, int] = {
    "J": 100, "K": 110, "L": 120, "M": 130, "N": 140, "P": 150, "Q": 160,
    "R": 170, "S": 180, "T": 190, "U": 200, "H": 210, "V": 240, "W": 270,
    "Y": 300, "(Y)": 300,
}

CONSTRUCTION_NAMES: dict[str, str] = {
    "R": "radial",
    "ZR": "radial",
    "D": "diagonal",
    "B": "bias_belted",
    "-": "diagonal",
}

# Rim diameters (inches) that exist on the market.
VALID_RIM_INCHES: set[float] = {float(x) for x in range(8, 31)} | {
    14.5, 15.5, 16.5, 17.5, 19.5, 22.5, 24.5,
}

# Tire classes that may prefix a metric size.
SIZE_PREFIXES: dict[str, str] = {
    "P": "passenger",
    "LT": "light_truck",
    "ST": "special_trailer",
    "T": "temporary_spare",
}

# Known brands. Keys are canonical names; values are extra spellings.
KNOWN_BRANDS: dict[str, list[str]] = {
    "Michelin": [], "Bridgestone": [], "Continental": [], "Pirelli": [],
    "Goodyear": ["GOOD YEAR"], "Dunlop": [], "Hankook": [], "Yokohama": [],
    "Firestone": [], "BFGoodrich": ["BF GOODRICH", "B.F.GOODRICH"],
    "Kumho": [], "Toyo": ["TOYO TIRES"], "Falken": [], "Nexen": [],
    "Nokian": [], "Vredestein": [], "General Tire": ["GENERAL"],
    "Uniroyal": [], "Cooper": [], "Kleber": [], "Barum": [], "Semperit": [],
    "Fulda": [], "Sava": [], "Debica": [], "Kormoran": [], "Tigar": [],
    "Riken": [], "Matador": [], "GT Radial": ["GTRADIAL"], "Nankang": [],
    "Maxxis": [], "Kenda": [], "Linglong": ["LING LONG"], "Sailun": [],
    "Triangle": [], "Westlake": [], "Goodride": [], "Giti": [],
    "Laufenn": [], "Avon": [], "Firemax": [], "Hifly": [], "Rotalla": [],
    "Minerva": [], "Imperial": [], "Tracmax": [], "Lassa": [], "Petlas": [],
    "Starmaxx": [], "Marshal": [], "Achilles": [], "Accelera": [],
    "Federal": [], "Event": [], "Davanti": [], "Landsail": [], "Kelly": [],
    "Infinity": [], "Roadstone": [], "Toledo": [], "Austone": [],
    "Zeetex": [], "Windforce": [], "Aptany": [], "Mazzini": [], "Atlas": [],
    "Delinte": [], "Blacklion": [], "Wanli": [], "Doublestar": [],
    "Ovation": [], "Compasal": [], "Torque": [], "Evergreen": [],
    "Armstrong": [], "Mastercraft": [], "Ironman": [], "Hercules": [],
    "Sumitomo": [], "Milestar": [], "Atturo": [], "Vee Rubber": [],
    "Mickey Thompson": [], "Nitto": [], "Pirelli Cinturato": [],
}

KNOWN_FLAGS: dict[str, str] = {
    "XL": "extra_load",
    "EXTRA LOAD": "extra_load",
    "RF": "reinforced",
    "REINFORCED": "reinforced",
    "M+S": "mud_and_snow",
    "M/S": "mud_and_snow",
    "M&S": "mud_and_snow",
    "3PMSF": "three_peak_mountain_snowflake",
    "TUBELESS": "tubeless",
    "TL": "tubeless",
    "RFT": "run_flat",
    "ROF": "run_flat",
    "SSR": "run_flat",
    "ZP": "run_flat",
    "RUN FLAT": "run_flat",
    "RUNFLAT": "run_flat",
    "DSST": "run_flat",
    "EMT": "run_flat",
    "FR": "rim_protector",
    "MFS": "rim_protector",
}
