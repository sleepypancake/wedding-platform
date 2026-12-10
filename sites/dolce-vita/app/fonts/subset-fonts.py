"""Обрезка шрифтов сайта (ADR-04, ADR-07). Запуск разовый, вне репозитория:

    python3 -m venv /tmp/fonts-venv && /tmp/fonts-venv/bin/pip install fonttools brotli
    SRC=<папка с исходниками Google Fonts> ARIAN=<папка с Arian AMU Serif> OUT=<куда> \
      /tmp/fonts-venv/bin/python -I subset-fonts.py

SRC: CG.ttf, CGI.ttf (Cormorant Garamond и Italic), MR.ttf (Manrope), NSA.ttf (Noto Sans Armenian)
из репозитория google/fonts; ARIAN: arnamu_serif.ttf и arnamu_serif_italic.ttf.
"""

import os

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SRC = os.environ['SRC'].rstrip('/') + '/'
ARIAN = os.environ['ARIAN'].rstrip('/') + '/'
OUT = os.environ['OUT'].rstrip('/') + '/'

LATIN = (
    list(range(0x20, 0x7F))
    + list(range(0xA0, 0x100))
    + [0x131, 0x152, 0x153, 0x2BB, 0x2BC, 0x2C6, 0x2DA, 0x2DC, 0x304, 0x308, 0x329]
    + list(range(0x2000, 0x2070))
    + [0x2074, 0x20AC, 0x2116, 0x2122, 0x2191, 0x2193, 0x2197, 0x2212, 0x2215, 0xFEFF, 0xFFFD]
)
CYR = [0x301] + list(range(0x400, 0x460)) + [0x490, 0x491, 0x4B0, 0x4B1, 0x2116]
ARM = list(range(0x530, 0x590)) + list(range(0xFB13, 0xFB18))


def build(src, name, unicodes, axes=None, family=None):
    font = TTFont(src)
    if axes:
        font = instancer.instantiateVariableFont(font, axes, inplace=False)
    if family:  # изменённый Arian: новое имя без «Arian», «AMU», «Tarumian»
        for rec in font['name'].names:
            italic = 'Italic' in rec.toUnicode()
            if rec.nameID in (1, 16):
                rec.string = family
            elif rec.nameID == 4:
                rec.string = family + (' Italic' if italic else '')
            elif rec.nameID == 6:
                rec.string = family.replace(' ', '') + ('-Italic' if italic else '-Regular')
            elif rec.nameID == 3:
                rec.string = family + ' subset'
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['kern', 'liga', 'calt', 'locl', 'mark', 'mkmk', 'ccmp']
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17]
    options.notdef_outline = True
    options.hinting = False
    options.desubroutinize = True
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)
    font.flavor = 'woff2'
    font.save(OUT + name)


build(SRC + 'CG.ttf', 'cormorant-garamond-regular.woff2', LATIN + CYR, {'wght': 400})
build(SRC + 'CGI.ttf', 'cormorant-garamond-italic.woff2', LATIN + CYR, {'wght': 400})
build(SRC + 'MR.ttf', 'manrope-regular.woff2', LATIN + CYR, {'wght': 400})
build(SRC + 'NSA.ttf', 'noto-sans-armenian-regular.woff2', ARM, {'wght': 400, 'wdth': 100})
build(ARIAN + 'arnamu_serif.ttf', 'dolce-armenian-serif-regular.woff2', ARM, family='Dolce Armenian Serif')
build(ARIAN + 'arnamu_serif_italic.ttf', 'dolce-armenian-serif-italic.woff2', ARM, family='Dolce Armenian Serif')
