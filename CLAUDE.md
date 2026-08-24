# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository purpose

This is the "Módulo 0 - Prep" coursework repo for Henry's coding bootcamp. It contains a sequence of numbered lesson folders (`01-Git` through `09-CSS-Positioning`), each with course material and a `homework/` exercise the student completes by filling in stubbed-out functions until the module's Jest test suite passes. This is student content, not an application — there is no build, server, or app code to run.

## Commands

Install dependencies first: `npm install`.

Run a specific module's test suite (each is mapped to a numbered `test<N>` script in `package.json`):

```bash
npm run test2   # 02-JS-I  -> JSI.test.js
npm run test3   # 03-JS-II -> JSII.test.js
npm run test4   # 04-JS-III -> JSIII.test.js
npm run test5   # 05-JS-IV -> JSIV.test.js
npm run test6   # 06-JS-V  -> JSVI.test.js
npm run test7   # 07-JS-VI -> JSVI.test.js
```

Each `testN` script runs Jest filtered to that module's test file and writes results to `0N-.../homework/tests/result.json` (used by the submit flow below). To just run and see output for one module without writing that file, use Jest directly, e.g. `npx jest JSI.test.js`.

`npm test` runs the full Jest suite (all modules) with coverage disabled.

There is no lint script wired into `package.json` even though `eslint` is a devDependency; homework files carry an `/* eslint-disable no-undef */` comment at the top of test files instead.

08-HTML and 09-CSS-Positioning have no Jest tests — homework there is graded by review, not automated tests.

## Architecture / structure

Each module folder `0N-Topic/` follows the same shape:

- `README.md` — lesson content/instructions for that module.
- `homework/homework.js` — the file the student edits. Functions start with empty bodies (or `null` placeholders) and must be implemented; the bottom of the file has a fixed `module.exports` block that **must not be modified**.
- `homework/tests/<Name>.test.js` — the Jest spec for that module, `require`s `../homework.js` and asserts against it. These test files are the source of truth for exercise requirements — don't rewrite them to make homework.js pass.
- `homework/README.md` — per-exercise instructions, often linking to a private `solution` branch on the upstream `atralice/Curso.Prep.Henry` repo for reference solutions.

08-HTML and 09-CSS-Positioning break this pattern slightly: homework is a static `.html`/`.css` file pair under `homework/`, not `homework.js`, and there's a `demos/` (or `demo/`) folder with in-class example HTML/CSS.

`submit.js` is minified/obfuscated (not meant to be read or edited) — it's the CLI the student runs as `node submit.js {numeroHomework}` after finishing a module. It commits the module's homework, pushes to the student's own fork, and reports the module's Jest pass count to a Henry grading endpoint. Homework 1 (`01-Git`) is submitted outside this repo and isn't part of the numeric submit flow.

## Working on homework files

When asked to complete or fix a homework exercise:
- Only edit the function bodies inside `homework.js` (or the HTML/CSS files for modules 08/09) — never change `module.exports`, function signatures, or the test files, since grading depends on both staying intact.
- Verify against the matching `testN` script or `npx jest <TestFile>` before considering it done.
