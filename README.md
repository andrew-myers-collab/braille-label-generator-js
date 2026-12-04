# braille-label-generator-js

[![ci](https://github.com/andrew-myers-collab/braille-label-generator-js/actions/workflows/ci.yml/badge.svg)](https://github.com/andrew-myers-collab/braille-label-generator-js/actions/workflows/ci.yml)

Braille labels for rooms, drawers, and household items are expensive to order one at a time, and home-printed labels often have dots of the wrong size or spacing. `braille-label-generator-js` turns plain text into uncontracted Unified English Braille (UEB, grade 1) and writes a printable binary STL plate. Dot sizes come from public specifications. It is a JavaScript (Node) port of the Python project `braille-label-generator`, with the same rules, rule IDs, rounding, exit codes, and output on the same synthetic data. It has no npm dependency.

## Quick start

Needs Node 20 or newer. No install step.

```
node bin/cli.js translate "Room 101" --dots
node bin/cli.js make "Pantry" -o pantry.stl
node bin/cli.js batch samples/labels.csv -o out
node bin/cli.js demo
node --test
```

Other commands: `presets` lists the dot presets. `ranges [--preset NAME]` compares each dimension with the ADA table and prints `inside` or `outside`.

`make` and `batch` accept `--preset NAME` or custom `--dot-base --dot-height --dot-pitch --cell-pitch --line-pitch` (not both), plus `--max-cells`, `--max-lines`, `--margin`, `--thickness`. A batch CSV has the columns `id,text`.

Exit codes: 0 OK, 1 input error (a `BRLnnn` rule), 2 usage error or unreadable file.

## Sample output

Real output of `node bin/cli.js demo`:

```
Pantry  ⠠⠏⠁⠝⠞⠗⠽  7 cells, 1 line, plate 53.1 x 14.4 x 2.0 mm, 23 dots -> demo-out/pantry.stl
Room 101  ⠠⠗⠕⠕⠍⠀⠼⠁⠚⠁  10 cells, 1 line, plate 73.6 x 14.4 x 2.0 mm, 23 dots -> demo-out/room-101.stl
EXIT  ⠠⠠⠑⠭⠊⠞  6 cells, 1 line, plate 46.2 x 14.4 x 2.0 mm, 14 dots -> demo-out/exit.stl
Kitchen  ⠠⠅⠊⠞⠉⠓⠑⠝  8 cells, 1 line, plate 59.9 x 14.4 x 2.0 mm, 20 dots -> demo-out/kitchen.stl
Mug 2  ⠠⠍⠥⠛⠀⠼⠃  7 cells, 1 line, plate 53.1 x 14.4 x 2.0 mm, 17 dots -> demo-out/mug-2.stl
Spices  ⠠⠎⠏⠊⠉⠑⠎  7 cells, 1 line, plate 53.1 x 14.4 x 2.0 mm, 17 dots -> demo-out/spices.stl
Rm 3a  ⠠⠗⠍⠀⠼⠉⠰⠁  8 cells, 1 line, plate 59.9 x 14.4 x 2.0 mm, 17 dots -> demo-out/rm-3a.stl
Well-known  ⠠⠺⠑⠇⠇⠤⠅⠝⠕⠺⠝  11 cells, 1 line, plate 80.5 x 14.4 x 2.0 mm, 32 dots -> demo-out/well-known.stl
Room 101  ⠠⠗⠕⠕⠍⠀⠼⠁⠚⠁  10 cells, 1 line, plate 73.6 x 14.4 x 2.0 mm, 23 dots -> demo-out/room-101-ada-2010.stl
Room 101  ⠠⠗⠕⠕⠍⠀⠼⠁⠚⠁  10 cells, 1 line, plate 66.0 x 14.5 x 2.0 mm, 23 dots -> demo-out/room-101-ukaaf-b008.stl
Room 101  ⠠⠗⠕⠕⠍⠀⠼⠁⠚⠁  10 cells, 1 line, plate 67.8 x 14.1 x 2.0 mm, 23 dots -> demo-out/room-101-nls-800.stl
11 labels written (8 rows with ada-2010, Room 101 with each of 3 presets)
```

`node bin/cli.js translate "Room 101" --dots`:

```
⠠⠗⠕⠕⠍⠀⠼⠁⠚⠁
⠠ 6 | ⠗ 1235 | ⠕ 135 | ⠕ 135 | ⠍ 134 | ⠀ - | ⠼ 3456 | ⠁ 1 | ⠚ 245 | ⠁ 1
```

## Dot presets

All sizes in mm. Dot pitch is the spacing inside a cell, center to center.

| Preset | Base diameter | Height | Dot pitch | Cell pitch | Line pitch | Source |
|---|---|---|---|---|---|---|
| ada-2010 (default) | 1.55 | 0.75 | 2.40 | 6.85 | 10.10 | Midpoints of 2010 ADA Standards Table 703.3.1 |
| ukaaf-b008 | 1.50 | 0.50 | 2.50 | 6.00 | 10.00 | UKAAF B008, April 2017 (paper braille) |
| nls-800 | 1.44 | 0.48 | 2.34 | 6.22 | 10.16 | NLS Specification 800, Feb 2008, sect. 3.2 (paper) |

ADA Table 703.3.1 ranges used by `ranges`: base 1.5 to 1.6, height 0.6 to 0.9, dot pitch 2.3 to 2.5, cell pitch 6.1 to 7.6, line pitch 10.0 to 10.2.

The UKAAF and NLS presets describe paper braille. Raised plastic dots follow the ADA ranges. The NLS values are inch values converted to mm; the original README explains the base and line pitch choices.

## Translation rules

Characters: a-z, A-Z, 0-9, space, and `, . ? ! - ' : ;`. Anything else is rejected with BRL001, and the message names the character and its position.

- Capital letter: dot 6 before each capital. An all-capital run of 2 or more letters gets the capitals word indicator (dots 6, 6) once.
- Number: the numeric indicator (dots 3456) starts a digit run. A comma or period between two digits stays in numeric mode. Any other character ends it.
- Grade 1 indicator (dots 56): placed before a lowercase a-j that follows a digit, so `3a` is not read as a number.
- Line wrap: greedy, at spaces, up to `--max-cells` per line (default 20), up to `--max-lines` lines (default 4).

Not covered: contracted (grade 2) braille, other braille codes and languages, the capitals passage indicator, typeforms, raised print letters, mounting holes, back-translation.

Error codes: BRL001 unsupported character, BRL002 empty text, BRL003 word longer than `--max-cells`, BRL004 too many lines, BRL005 unknown preset or preset mixed with custom dot options, BRL010 custom value out of range, BRL011 dots touch, BRL012 cells run together, BRL013 lines too close, BRL014 dot taller than a half sphere, BRL015 bad CSV.

## Design notes

- `src/braille.js` translates and wraps. `src/dims.js` holds presets and checks. `src/layout.js` places dots. `src/mesh.js` writes the STL. `src/csv.js` reads batch files. `src/cli.js` parses options and runs commands. Each command returns its exit code; `bin/cli.js` sets `process.exitCode`.
- Each dot is a spherical cap (base radius r, height h, sphere radius (r^2 + h^2) / (2h)) built from 16 segments and 4 rings, with a 0.05 mm skirt below the plate top.
- The STL is one binary file with separate closed shells: the plate box and one shell per dot.
- A batch checks every row first and writes nothing if any row has an error.
- Number text follows the original: whole-number floats print with `.0` in messages, `fmt1` rounds half up, and `ranges` and `presets` use fixed two-decimal text.
- The golden tests run the CLI in a temporary folder and compare exit code, stdout, stderr, and the SHA-256 of each STL file with the output of the original. On the build machine the STL bytes are identical. A different JavaScript engine could differ in the last bit of a `sin` or `cos` result; the golden test would then show the file.

## Differences from the original

- No SVG output. The `--svg` option of `make` does not exist (it gives a usage error, exit 2). `batch` and `demo` write STL files only.
- No HTML, preview images, or OpenSCAD render step.
- Option abbreviations that Python `argparse` accepts (for example `--dot-b`) are not accepted. The text of usage messages differs; the exit code (2) is the same.
- The text after `file error:` comes from Node, not Python.
- The original has no JSON report, so this port has none. The main text output is the same.
- All BRL001 to BRL015 rules are ported.

## Limits

- Grade 1 only, for the character set above.
- `ranges` reports only inside or outside each ADA range. It does not claim that a label meets any code.
- Dot shapes are a 16-segment approximation of a sphere.

## Print notes

Print the plate flat, with the dots facing up. Use 0.1 mm layers. Check the dots by touch before you use a label.

Labels are a convenience. A braille reader should check every label. Output is not checked for conformance with any building code.

## Tests

```
node --test
```

## Data

All data is synthetic. The sample labels in `samples/` are made-up words.

## References

- 2010 ADA Standards for Accessible Design, section 703.3.1 and Table 703.3.1 (U.S. DOJ, 2010).
- UKAAF, "Standard dimensions for the UK Braille Cell", document B008, April 2017.
- Library of Congress NLS Specification 800, February 2008, section 3.2, as reproduced on the BANA page "Size and Spacing of Braille Characters".
- ICEB, The Rules of Unified English Braille, Third Edition, 2024.

## License

MIT. See [LICENSE](LICENSE).
