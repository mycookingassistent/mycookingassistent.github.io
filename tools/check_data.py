#!/usr/bin/env python3
"""Перевірка бази рецептів і продуктів.

Запуск з папки проєкту:
    python3 tools/check_data.py

Можна перевірити й інші файли:
    python3 tools/check_data.py шлях/до/recipes.json шлях/до/products.json

Що перевіряє:
  1. обидва файли — правильний JSON, є всі обов'язкові поля потрібного типу;
  2. кожен продукт у рецептах і кожна заміна є в каталозі продуктів;
  3. прийоми їжі, стиль і одиниці виміру — лише з дозволених значень;
  4. у «щадних» рецептах (gentle: true) немає заборонених продуктів і способів готування
     (за правилами з docs/PLAN.md — наскільки це можна перевірити за назвами й словами);
  5. калорії схожі на суму білків, жирів і вуглеводів;
  6. поле course: у кожного обіду й вечері — «first» (перше, суп) або «second» (друге);
  7. у каталозі немає «некласичних» продуктів (нут, минтай, батат тощо — див. NON_CLASSIC_PRODUCTS);
  8. якщо поруч є photos.json — його ключі це справжні id рецептів, у кожного фото є url, author і page;
  9. добавки «за бажанням» (верхній рівень addons у recipes.json): кожна має продукт із каталогу, кількість,
     одиницю, nutrition (ккал, білки, жири, вуглеводи) і gentle; у рецептах поле addons — лише id з цього каталогу;
 10. у текстах рецептів немає вилучених «некласичних» продуктів (льон, минтай, нут тощо);
 11. у кожного сніданку є поле taste: лише «sweet» (солодкий) або «savory» (солоний);
 12. друкує, скільки рецептів на кожен прийом їжі (обід — окремо перші й другі, сніданок — солодкі й солоні),
     скільки щадних і звичайних.

Код завершення 0 — помилок немає, 1 — є помилки (їх список видно вище).
Попередження (⚠) — підказки, вони не заважають.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_RECIPES = ROOT / "data" / "recipes.json"
DEFAULT_PRODUCTS = ROOT / "data" / "products.json"

MEALS = {"breakfast": "Сніданок", "lunch": "Обід", "dinner": "Вечеря", "snack": "Перекус"}
STYLES = {"pp": "ПП", "regular": "Звичайні"}
UNITS = ["г", "мл", "шт", "ст. л.", "ч. л.", "дрібка", "за смаком"]
ADDON_UNITS = ["г", "мл", "шт", "ст. л.", "ч. л."]       # добавка має конкретну кількість
ADDON_KEYS = {"product", "amount", "unit", "nutrition", "gentle"}
NUTRITION_KEYS = ("kcal", "protein", "fat", "carbs")
ADDED_BY = {"base", "nastya"}
COURSES = {"first": "перші", "second": "другі"}      # поле course: для обідів і вечер
TASTES = {"sweet": "солодкі", "savory": "солоні"}    # поле taste: для сніданків
SOUP_WORDS = ("суп", "борщ", "щі", "юшка", "уха", "бульйон")
PHOTO_SOURCES = {"Unsplash", "Pexels", "Wikimedia Commons"}

# Продукти, яких немає в каталозі: не класичні (не лежать у кожному українському супермаркеті
# і не готуються щодня). Якщо хтось їх додасть знову — скрипт зупинить.
NON_CLASSIC_PRODUCTS = {
    "chickpeas": "нут", "pollock": "минтай", "sweet-potato": "батат", "red-lentils": "червона сочевиця",
    "lentils": "сочевиця", "chia": "чіа", "flax-seeds": "льон", "tahini": "тахіні",
    "plant-milk": "рослинне молоко", "oat-milk": "вівсяне молоко", "soy-milk": "соєве молоко",
    "almond-milk": "мигдальне молоко", "oat-flour": "вівсяне борошно", "turkey-mince": "фарш з індички",
    "salmon": "лосось", "spinach": "шпинат", "soy-sauce": "соєвий соус", "quinoa": "кіноа",
    "couscous": "кускус", "bulgur": "булгур", "tofu": "тофу", "kale": "кейл",   # авокадо дозволено з 25.12: добавка до сніданків
    "arugula": "руккола", "hummus": "хумус", "protein-powder": "протеїн", "coconut-milk": "кокосове молоко",
}
ID_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
# Слова в назвах, кроках і примітках, що вказують на вилучені «некласичні» продукти (лишились після заміни)
NON_CLASSIC_WORDS = re.compile(
    r"\bльон\w*|\bминта\w*|\bбатат\w*|\bнут(?:у|ом|і|и)?\b|\bшпинат\w*|\bчіа\b|\bтахін\w*|\bсоєв\w*|\bлосос\w*"
    r"|\bсочевиц\w*|рослинн\w+\s+молок\w*|вівсян\w+\s+борошн\w*|фарш\w*\s+(?:з\s+)?індичк\w*|індич\w+\s+фарш\w*"
    r"|\bкіноа\b|\bкускус\w*|\bбулгур\w*|\bтофу\b", re.IGNORECASE)

# --- Правила «щадне» (docs/PLAN.md) ---------------------------------------------------

# Продукти, яких немає у «щадних» рецептах: id -> чому
GENTLE_FORBIDDEN_PRODUCTS = {
    "garlic": "часник",
    "green-onion": "сира цибуля",
    "tomato": "кисле: свіжі томати",
    "tomato-paste": "кисле: томатна паста",
    "tomato-sauce": "кисле: томатний соус",
    "ketchup": "кетчуп",
    "mayonnaise": "майонез",
    "mustard": "гірчиця",
    "horseradish": "хрін",
    "adjika": "аджика",
    "chili": "гострий перець",
    "hot-pepper": "гострий перець",
    "vinegar": "оцет",
    "lemon": "кисле: лимон",
    "lemon-juice": "кисле: лимонний сік",
    "orange": "кисле: цитрусові",
    "grapefruit": "кисле: цитрусові",
    "lime": "кисле: цитрусові",
    "cranberries": "кислі ягоди",
    "currants": "кислі ягоди",
    "sea-buckthorn": "кислі ягоди",
    "cabbage": "біла капуста",
    "mushrooms": "гриби",
    "cocoa": "какао",
    "dark-chocolate": "шоколад",
    "chocolate": "шоколад",
    "coffee": "кава",
    "wine": "алкоголь",
    "beer": "алкоголь",
    "alcohol": "алкоголь",
    "soda": "газовані напої",
    "pork": "жирна свинина",
    "lard": "сало",
    "bacon": "копчене",
    # шинка варена не заборонена (добавка до сніданків, рішення 25.12); копчену ловить слово «копчен»
    "sausage": "копчене/ковбаса",
    "smoked-sausage": "копчене",
    "pickles": "мариноване",
}
# Цілі групи, яких немає у «щадних» рецептах: id групи -> чому
GENTLE_FORBIDDEN_GROUPS = {"legumes": "бобові"}
# Лише «за бажанням» (optional: true)
GENTLE_ONLY_OPTIONAL = {"black-pepper": "чорний перець — лише «за бажанням»"}
# Лише попередження
GENTLE_WARN = {"paprika": "паприка: переконайтесь, що вона солодка, не гостра"}

# Слова в назві, кроках і примітках «щадних» рецептів: (шаблон, що це)
GENTLE_BAD_WORDS = [
    (r"смаж|обсмаж|підсмаж|пасеру|фритюр", "смаження/обсмажування"),
    (r"гриль", "гриль"),
    (r"на сковород", "сковорода (тут смажать; для щадних — каструля чи сотейник)"),
    (r"оцет|оцту|оцтом", "оцет"),
    (r"майонез", "майонез"),
    (r"кетчуп", "кетчуп"),
    (r"гірчиц", "гірчиця"),
    (r"хрін", "хрін"),
    (r"аджик", "аджика"),
    (r"чилі", "чилі"),
    (r"гостр(ий|ого|ому|им|і|их)\s+(перец|перц|спеці|соус)", "гостре"),
    (r"копчен", "копчене"),
    (r"маринован", "мариноване"),
    (r"лимон|цитрус|апельсин|грейпфрут|\bлайм", "кисле (цитрусові)"),
    (r"журавлин|смородин|обліпих|аґрус|агрус|кислиц", "кислі ягоди"),
    (r"томат|помідор", "кисле (томати)"),
    (r"квасол|\bгорох|\bгорошок|\bнут(у|ом|і|и)?\b|сочевиц|бобов", "бобові"),
    (r"гриб|печериц", "гриби"),
    (r"білокачанн|біл(а|ої|у|ою)\s+капуст|капуст\w*\s+біл", "біла капуста"),
    (r"\bкав(а|и|у|ою)\b|какао|шоколад", "кава/какао/шоколад"),
    (r"газован|алкогол|\bпиво\b|\bвино\b|коньяк|горілк", "газоване/алкоголь"),
    (r"сир(а|ої|у|ій|им)\s+цибул|сир(ий|ого|им)\s+часник", "сира цибуля/часник"),
    (r"часник", "часник"),
    (r"\bсал(о|а|у|ом)\b|свинин|бекон|ковбас|сосиск", "жирне/копчене м'ясо"),
    (r"зі шкірою|зі шкіркою", "шкіра птиці"),
]
NEGATIONS = re.compile(r"(?:^|[\s(,;—-])(без|не|нічого не|ні|замість)(?=[\s,;)])", re.IGNORECASE)

errors = []
warnings = []


def err(where, msg):
    errors.append(f"{where}: {msg}")


def warn(where, msg):
    warnings.append(f"{where}: {msg}")


def is_num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def is_str(x):
    return isinstance(x, str) and x.strip() != ""


def load_json(path):
    try:
        text = Path(path).read_text(encoding="utf-8")
    except FileNotFoundError:
        errors.append(f"{path}: файлу немає")
        return None
    except OSError as e:
        errors.append(f"{path}: не вдалося прочитати ({e})")
        return None
    if text.startswith("﻿"):
        errors.append(f"{path}: на початку файлу службовий символ BOM — збережіть як UTF-8 без BOM")
        text = text.lstrip("﻿")
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        errors.append(f"{path}: невалідний JSON — рядок {e.lineno}, позиція {e.colno}: {e.msg}")
        return None


# --- Продукти ---------------------------------------------------------------------------

def check_products(doc):
    products = {}
    groups = {}
    if not isinstance(doc, dict):
        err("products.json", "на верхньому рівні має бути об'єкт {…}")
        return products, groups
    if doc.get("version") != 1:
        err("products.json", "поле version має дорівнювати 1")
    gl = doc.get("groups")
    if not isinstance(gl, list) or not gl:
        err("products.json", "немає списку groups")
        gl = []
    for i, g in enumerate(gl):
        w = f"products.json, група №{i + 1}"
        if not isinstance(g, dict):
            err(w, "має бути об'єкт")
            continue
        for k in ("id", "name", "emoji"):
            if not is_str(g.get(k)):
                err(w, f"немає поля {k}")
        gid = g.get("id")
        if is_str(gid):
            if not ID_RE.match(gid):
                err(w, f"id «{gid}» має бути латиницею, малими літерами, через дефіс")
            if gid in groups:
                err(w, f"id «{gid}» повторюється")
            groups[gid] = g
    pl = doc.get("products")
    if not isinstance(pl, list) or not pl:
        err("products.json", "немає списку products")
        pl = []
    names = {}
    for i, p in enumerate(pl):
        w = f"products.json, продукт №{i + 1}"
        if not isinstance(p, dict):
            err(w, "має бути об'єкт")
            continue
        pid = p.get("id")
        if not is_str(pid):
            err(w, "немає id")
            continue
        w = f"продукт «{pid}»"
        if pid in NON_CLASSIC_PRODUCTS:
            err(w, f"некласичний продукт ({NON_CLASSIC_PRODUCTS[pid]}): у каталозі лишаємо лише те, що є в кожному українському супермаркеті й що готують щодня")
        if not ID_RE.match(pid):
            err(w, "id має бути латиницею, малими літерами, через дефіс")
        if pid in products:
            err(w, "id повторюється")
        if not is_str(p.get("name")):
            err(w, "немає назви (name)")
        else:
            if p["name"] in names:
                warn(w, f"назва збігається з продуктом «{names[p['name']]}»")
            names[p["name"]] = pid
        if p.get("group") not in groups:
            err(w, f"група «{p.get('group')}» відсутня в groups")
        if not isinstance(p.get("always_home"), bool):
            err(w, "always_home має бути true або false")
        if not isinstance(p.get("substitutes"), list):
            err(w, "substitutes має бути списком (може бути [])")
        products[pid] = p
    for pid, p in products.items():
        subs = p.get("substitutes")
        if not isinstance(subs, list):
            continue
        seen = set()
        for s in subs:
            if not is_str(s) or s not in products:
                err(f"продукт «{pid}»", f"заміни «{s}» немає в каталозі")
            elif s == pid:
                err(f"продукт «{pid}»", "продукт не може замінювати сам себе")
            elif s in seen:
                err(f"продукт «{pid}»", f"заміна «{s}» повторюється")
            seen.add(s)
    return products, groups


# --- «Щадне» ----------------------------------------------------------------------------

def bad_words_in(text):
    """Повертає список (що знайшли, фрагмент). Слова після «без», «не», «замість» не рахуємо."""
    found = []
    for pattern, what in GENTLE_BAD_WORDS:
        for m in re.finditer(pattern, text, re.IGNORECASE):
            before = text[max(0, m.start() - 30):m.start()]
            # лише в межах того самого речення
            before = re.split(r"[.!?]", before)[-1]
            if NEGATIONS.search(" " + before):
                continue
            found.append((what, text[max(0, m.start() - 15):m.end() + 15].strip()))
            break
    return found


def check_gentle(rid, r, products):
    w = f"рецепт «{rid}» (щадний)"
    for ing in r["ingredients"]:
        pid = ing.get("product")
        p = products.get(pid)
        if pid in GENTLE_FORBIDDEN_PRODUCTS:
            err(w, f"у щадному рецепті заборонено: {GENTLE_FORBIDDEN_PRODUCTS[pid]} ({pid})")
        if p and p.get("group") in GENTLE_FORBIDDEN_GROUPS:
            err(w, f"у щадному рецепті заборонено: {GENTLE_FORBIDDEN_GROUPS[p['group']]} ({pid})")
        if pid in GENTLE_ONLY_OPTIONAL and ing.get("optional") is not True:
            err(w, f"{GENTLE_ONLY_OPTIONAL[pid]} (поставте optional: true або приберіть)")
        if pid in GENTLE_WARN:
            warn(w, GENTLE_WARN[pid])
        # заміни не мають вести до забороненого
        subs = ing.get("substitutes") if isinstance(ing.get("substitutes"), list) else (p or {}).get("substitutes", [])
        for s in subs or []:
            sp = products.get(s)
            if s in GENTLE_FORBIDDEN_PRODUCTS or (sp and sp.get("group") in GENTLE_FORBIDDEN_GROUPS):
                err(w, f"заміна «{s}» для «{pid}» суперечить правилам «щадне»")
    texts = [("назва", r.get("title", ""))]
    texts += [(f"крок {i + 1}", s) for i, s in enumerate(r.get("steps", [])) if isinstance(s, str)]
    texts += [(f"примітка до «{ing.get('product')}»", ing.get("note", "")) for ing in r["ingredients"] if isinstance(ing.get("note"), str)]
    for where, text in texts:
        for what, frag in bad_words_in(text):
            err(w, f"{where}: «…{frag}…» — {what}")


# --- Добавки «за бажанням» -------------------------------------------------------------------

def check_addons(doc, products):
    """Каталог добавок на верхньому рівні recipes.json: поле addons — список об'єктів
    {product, amount, unit, nutrition{kcal, protein, fat, carbs}, gentle}. Назву беремо з products.json."""
    addons = {}
    if not isinstance(doc, dict) or "addons" not in doc:
        return addons
    al = doc["addons"]
    if not isinstance(al, list) or not al:
        err("recipes.json, addons", "має бути непорожнім списком об'єктів (або приберіть поле)")
        return addons
    for i, a in enumerate(al):
        w = f"добавка №{i + 1}"
        if not isinstance(a, dict):
            err(w, "має бути об'єкт")
            continue
        pid = a.get("product")
        if not is_str(pid) or pid not in products:
            err(w, f"product «{pid}» немає в каталозі products.json (спершу додайте продукт)")
            continue
        w = f"добавка «{pid}»"
        if pid in addons:
            err(w, "добавка повторюється")
        for k in a:
            if k not in ADDON_KEYS:
                err(w, f"зайве поле «{k}» (є: {', '.join(sorted(ADDON_KEYS))})")
        amount, unit = a.get("amount"), a.get("unit")
        if not (is_num(amount) and amount > 0):
            err(w, "amount має бути числом більше 0")
        if unit not in ADDON_UNITS:
            err(w, f"unit «{unit}» не дозволено (є: {', '.join(ADDON_UNITS)})")
        n = a.get("nutrition")
        if not isinstance(n, dict):
            err(w, "немає nutrition {kcal, protein, fat, carbs} — на вказану кількість")
        else:
            ok = True
            for k in NUTRITION_KEYS:
                if not (is_int(n.get(k)) and n[k] >= 0):
                    err(w, f"nutrition.{k} має бути цілим числом ≥ 0")
                    ok = False
            for k in n:
                if k not in NUTRITION_KEYS:
                    err(w, f"зайве поле nutrition.{k}")
            if ok:
                est = 4 * n["protein"] + 9 * n["fat"] + 4 * n["carbs"]
                if abs(est - n["kcal"]) > max(15, 0.25 * n["kcal"]):
                    warn(w, f"калорії ({n['kcal']}) не сходяться з БЖВ (за ними ≈ {est})")
        if not isinstance(a.get("gentle"), bool):
            err(w, "gentle має бути true або false")
        elif a["gentle"] is True:
            if pid in GENTLE_FORBIDDEN_PRODUCTS:
                err(w, f"gentle: true, але за правилами «щадне» це заборонено: {GENTLE_FORBIDDEN_PRODUCTS[pid]}")
            if products[pid].get("group") in GENTLE_FORBIDDEN_GROUPS:
                err(w, f"gentle: true, але група продукту заборонена у «щадних»: {GENTLE_FORBIDDEN_GROUPS[products[pid]['group']]}")
        addons[pid] = a
    return addons


# --- Рецепти ----------------------------------------------------------------------------

def check_photo(w, photo):
    if photo is None:
        return
    if not isinstance(photo, dict):
        err(w, "photo має бути null або об'єктом {url, author, page}")
        return
    for k in ("url", "author", "page"):
        if not is_str(photo.get(k)):
            err(w, f"у photo немає {k}")
    url, page = photo.get("url", ""), photo.get("page", "")
    if is_str(url) and not (url.startswith("https://images.unsplash.com/") or url.startswith("https://images.pexels.com/")):
        err(w, "фото лише з Unsplash або Pexels (прямий url images.unsplash.com / images.pexels.com)")
    if is_str(page) and not (page.startswith("https://unsplash.com/photos/") or page.startswith("https://www.pexels.com/photo/")):
        err(w, "page має вести на сторінку фото на unsplash.com або pexels.com")


def check_recipes(doc, products, addons):
    recipes = []
    counts = {"meals": {m: 0 for m in MEALS}, "styles": {s: 0 for s in STYLES}, "gentle": 0, "regular": 0,
              "courses": {m: {"first": 0, "second": 0} for m in ("lunch", "dinner")},
              "with_addons": 0, "addon_use": {a: 0 for a in addons},
              "tastes": {k: 0 for k in TASTES}}
    if not isinstance(doc, dict):
        err("recipes.json", "на верхньому рівні має бути об'єкт {…}")
        return recipes, counts
    if doc.get("version") != 1:
        err("recipes.json", "поле version має дорівнювати 1")
    rl = doc.get("recipes")
    if not isinstance(rl, list) or not rl:
        err("recipes.json", "немає списку recipes")
        return recipes, counts
    used_products = set()
    seen_ids = set()
    for i, r in enumerate(rl):
        w = f"recipes.json, рецепт №{i + 1}"
        if not isinstance(r, dict):
            err(w, "має бути об'єкт")
            continue
        rid = r.get("id")
        if not is_str(rid):
            err(w, "немає id")
            continue
        w = f"рецепт «{rid}»"
        if not ID_RE.match(rid):
            err(w, "id має бути латиницею, малими літерами, через дефіс")
        if rid in seen_ids:
            err(w, "id повторюється")
        seen_ids.add(rid)
        if not is_str(r.get("title")):
            err(w, "немає назви (title)")

        meals = r.get("meals")
        if not isinstance(meals, list) or not meals:
            err(w, "meals має бути непорожнім списком")
            meals = []
        for m in meals:
            if m not in MEALS:
                err(w, f"прийом їжі «{m}» не дозволено (є: {', '.join(MEALS)})")
        if len(set(meals)) != len(meals):
            err(w, "у meals є повтори")
        style = r.get("style")
        if not isinstance(style, list) or not style:
            err(w, "style має бути непорожнім списком")
            style = []
        for s in style:
            if s not in STYLES:
                err(w, f"стиль «{s}» не дозволено (є: {', '.join(STYLES)})")
        course = r.get("course")
        if any(m in ("lunch", "dinner") for m in meals):
            if course not in COURSES:
                err(w, "для обіду чи вечері потрібне поле course: «first» (перше, суп) або «second» (друге)")
            else:
                # слово шукаємо з початку слова, щоб «сухарях» не вважалося «уха»
                title_low = str(r.get("title", "")).lower()
                is_soup = any(re.search(r"(?<![а-яіїєґ'’])" + re.escape(word), title_low) for word in SOUP_WORDS)
                if is_soup and course != "first":
                    warn(w, "у назві суп чи борщ, а course не «first»")
                if course == "first" and not is_soup:
                    warn(w, "course «first», але в назві немає слова «суп», «борщ» тощо")
        elif course is not None:
            err(w, "поле course доречне лише в обідів і вечер")
        taste = r.get("taste")
        if "breakfast" in meals:
            if taste not in TASTES:
                err(w, "для сніданку потрібне поле taste: «sweet» (солодкий) або «savory» (солоний)")
        elif taste is not None:
            warn(w, "поле taste доречне лише в сніданків")
        if not isinstance(r.get("gentle"), bool):
            err(w, "gentle має бути true або false")
        if not (is_int(r.get("time_min")) and r["time_min"] > 0):
            err(w, "time_min має бути цілим числом хвилин більше 0")
        elif r["time_min"] > 360:
            warn(w, f"time_min = {r['time_min']} — це точно хвилини?")
        servings = r.get("servings")
        if not (is_int(servings) and servings >= 1):
            err(w, "servings має бути цілим числом від 1")
            servings = None

        n = r.get("nutrition_per_serving")
        if not isinstance(n, dict):
            err(w, "немає nutrition_per_serving")
        else:
            ok = True
            for k in ("kcal", "protein", "fat", "carbs"):
                if not (is_int(n.get(k)) and n[k] >= 0):
                    err(w, f"nutrition_per_serving.{k} має бути цілим числом ≥ 0")
                    ok = False
            if ok:
                est = 4 * n["protein"] + 9 * n["fat"] + 4 * n["carbs"]
                if abs(est - n["kcal"]) > max(30, 0.2 * n["kcal"]):
                    warn(w, f"калорії ({n['kcal']}) не сходяться з БЖВ (за ними ≈ {est})")
                if not 30 <= n["kcal"] <= 1500:
                    warn(w, f"калорій на порцію {n['kcal']} — перевірте")

        check_photo(w, r.get("photo", None))
        if "photo" not in r:
            err(w, "немає поля photo (може бути null)")

        ings = r.get("ingredients")
        if not isinstance(ings, list) or not ings:
            err(w, "ingredients має бути непорожнім списком")
            ings = []
        seen_products = set()
        main_count = 0
        for j, ing in enumerate(ings):
            wi = f"{w}, інгредієнт №{j + 1}"
            if not isinstance(ing, dict):
                err(wi, "має бути об'єкт")
                continue
            pid = ing.get("product")
            if pid not in products:
                err(wi, f"продукту «{pid}» немає в каталозі products.json")
                continue
            wi = f"{w}, «{pid}»"
            used_products.add(pid)
            if pid in seen_products:
                err(wi, "продукт у рецепті повторюється — об'єднайте в один рядок")
            seen_products.add(pid)
            unit, amount = ing.get("unit"), ing.get("amount", "немає")
            if unit not in UNITS:
                err(wi, f"одиниця «{unit}» не дозволена (є: {', '.join(UNITS)})")
            if amount == "немає":
                err(wi, "немає поля amount (число або null)")
            elif amount is None:
                if unit not in ("за смаком", "дрібка"):
                    err(wi, "amount: null можна лише з одиницею «за смаком» або «дрібка»")
            elif not (is_num(amount) and amount > 0):
                err(wi, "amount має бути числом більше 0 або null")
            elif unit == "за смаком":
                err(wi, "для «за смаком» amount має бути null")
            if "optional" in ing and not isinstance(ing["optional"], bool):
                err(wi, "optional має бути true або false")
            if "note" in ing and not is_str(ing["note"]):
                err(wi, "note має бути непорожнім рядком")
            if "substitutes" in ing:
                subs = ing["substitutes"]
                if not isinstance(subs, list):
                    err(wi, "substitutes має бути списком")
                else:
                    for s in subs:
                        if s not in products:
                            err(wi, f"заміни «{s}» немає в каталозі")
                        elif s == pid:
                            err(wi, "продукт не може замінювати сам себе")
            if ing.get("optional") is not True and not products[pid].get("always_home"):
                main_count += 1
        if ings and main_count == 0:
            warn(w, "усі інгредієнти «за бажанням» або завжди вдома")

        steps = r.get("steps")
        if not isinstance(steps, list) or not (3 <= len(steps) <= 8):
            err(w, f"кроків має бути від 3 до 8 (зараз: {len(steps) if isinstance(steps, list) else 'не список'})")
        else:
            for k, s in enumerate(steps):
                if not is_str(s):
                    err(w, f"крок {k + 1} порожній або не текст")
                elif len(s) > 400:
                    warn(w, f"крок {k + 1} задовгий ({len(s)} символів)")

        # добавки «за бажанням» до цього рецепта
        if "addons" in r:
            ra = r["addons"]
            if not isinstance(ra, list) or not ra:
                err(w, "addons має бути непорожнім списком id добавок (або приберіть поле)")
            else:
                seen_a = set()
                for a in ra:
                    if not is_str(a) or a not in addons:
                        err(w, f"добавки «{a}» немає в каталозі addons (верхній рівень recipes.json)")
                    elif a in seen_a:
                        err(w, f"добавка «{a}» повторюється")
                    else:
                        seen_a.add(a)
                        counts["addon_use"][a] += 1
                        if a in seen_products:
                            warn(w, f"добавка «{a}» уже є серед інгредієнтів — зайва")
                if "breakfast" not in meals:
                    warn(w, "добавки поки лише для сніданків (docs/DATA_FORMAT.md)")
                counts["with_addons"] += 1

        # вилучені «некласичні» продукти не мають лишатися в текстах
        texts = [("назва", r.get("title", ""))]
        if isinstance(steps, list):
            texts += [(f"крок {k + 1}", s) for k, s in enumerate(steps) if isinstance(s, str)]
        texts += [(f"примітка до «{i.get('product')}»", i.get("note", "")) for i in ings if isinstance(i, dict) and isinstance(i.get("note"), str)]
        for where, text in texts:
            m = NON_CLASSIC_WORDS.search(text) if isinstance(text, str) else None
            if m:
                err(w, f"{where}: згадано «{m.group(0)}» — такого продукту вже немає в базі (замініть на класичний)")

        src = r.get("source")
        if not isinstance(src, dict) or not is_str(src.get("name")) or not is_str(src.get("url")):
            err(w, "source має містити name та url")
        elif not src["url"].startswith("https://"):
            err(w, "source.url має починатися з https://")
        if r.get("added_by") not in ADDED_BY:
            err(w, "added_by має бути «base» або «nastya»")

        if r.get("gentle") is True and ings:
            check_gentle(rid, r, products)

        for m in set(meals):
            if m in counts["meals"]:
                counts["meals"][m] += 1
            if m in counts["courses"] and r.get("course") in COURSES:
                counts["courses"][m][r["course"]] += 1
        for s in set(style):
            if s in counts["styles"]:
                counts["styles"][s] += 1
        counts["gentle" if r.get("gentle") is True else "regular"] += 1
        if "breakfast" in meals and r.get("taste") in TASTES:
            counts["tastes"][r["taste"]] += 1
        recipes.append(r)

    for a, n_use in counts["addon_use"].items():
        if n_use == 0:
            warn(f"добавка «{a}»", "жоден рецепт її не підключає")
    used_products |= set(addons)          # продукти добавок теж «використані»
    unused = [pid for pid, p in products.items() if pid not in used_products and not p.get("always_home")]
    counts["unused"] = unused
    return recipes, counts


def check_photos(path, recipe_ids):
    """photos.json (веде сесія «Фото страв»): ключі — справжні id рецептів, у кожного фото є url, author, page."""
    doc = load_json(path)
    if doc is None:
        return {}
    if not isinstance(doc, dict) or not isinstance(doc.get("photos"), dict):
        err("photos.json", "має бути об'єкт з полем photos: { id: {…} }")
        return {}
    photos = doc["photos"]
    for rid, ph in photos.items():
        w = f"photos.json, «{rid}»"
        if rid not in recipe_ids:
            err(w, "такого рецепта немає в recipes.json (ключ має бути справжнім id)")
        if not isinstance(ph, dict):
            err(w, "має бути об'єкт {url, author, page, source}")
            continue
        for k in ("url", "author", "page"):
            if not is_str(ph.get(k)):
                err(w, f"немає поля {k}")
        for k in ("url", "page"):
            if is_str(ph.get(k)) and not ph[k].startswith("https://"):
                err(w, f"{k} має починатися з https://")
        src = ph.get("source")
        if is_str(src) and src not in PHOTO_SOURCES:
            warn(w, f"джерело «{src}» не з дозволених ({', '.join(sorted(PHOTO_SOURCES))})")
        if src == "Wikimedia Commons" and not is_str(ph.get("license")):
            err(w, "для Wikimedia Commons потрібне поле license")
    return photos


def main(argv):
    recipes_path = Path(argv[1]) if len(argv) > 1 else DEFAULT_RECIPES
    products_path = Path(argv[2]) if len(argv) > 2 else DEFAULT_PRODUCTS

    products_doc = load_json(products_path)
    recipes_doc = load_json(recipes_path)
    products, groups = check_products(products_doc) if products_doc is not None else ({}, {})
    addons = check_addons(recipes_doc, products) if recipes_doc is not None and products else {}
    recipes, counts = check_recipes(recipes_doc, products, addons) if recipes_doc is not None and products else ([], None)
    photos_path = recipes_path.with_name("photos.json")
    photos = check_photos(photos_path, {r.get("id") for r in recipes}) if photos_path.exists() else {}

    if warnings:
        print("Попередження:")
        for x in warnings:
            print("  ⚠", x)
        print()
    if errors:
        print("ПОМИЛКИ:")
        for x in errors:
            print("  ✗", x)
        print(f"\nЗнайдено помилок: {len(errors)}. Виправте їх і запустіть перевірку знову.")
        return 1

    visible = sum(1 for p in products.values() if not p.get("always_home"))
    print(f"Продуктів у каталозі: {len(products)} (людині показуються {visible}), груп: {len(groups)}")
    print(f"Рецептів: {len(recipes)}")
    print("За прийомами їжі (рецепт може бути в кількох):")
    for m, label in MEALS.items():
        extra = ""
        if m in counts["courses"]:
            extra = f" (перших {counts['courses'][m]['first']}, других {counts['courses'][m]['second']})"
        if m == "breakfast":
            extra = f" (солодких {counts['tastes']['sweet']}, солоних {counts['tastes']['savory']})"
        print(f"  {label}: {counts['meals'][m]}{extra}")
    print(f"Щадних: {counts['gentle']}, звичайних: {counts['regular']}")
    if addons or counts["with_addons"]:
        gentle_addons = sum(1 for a in addons.values() if a.get("gentle") is True)
        print(f"Добавок «за бажанням»: {len(addons)} (щадних {gentle_addons}); підключено до {counts['with_addons']} рецептів")
    print("За стилем (рецепт може мати обидва): " + ", ".join(f"{STYLES[s]}: {counts['styles'][s]}" for s in STYLES))
    with_photo = sum(1 for r in recipes if r.get("photo") or r.get("id") in photos)
    print(f"З фото: {with_photo}, без фото: {len(recipes) - with_photo}" + (f" (у photos.json: {len(photos)})" if photos_path.exists() else ""))
    if counts["unused"]:
        print(f"Продуктів, яких поки немає в жодному рецепті: {len(counts['unused'])} (це нормально — вони для вибору «їм / не їм»)")
    print("\nПомилок немає ✓")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
