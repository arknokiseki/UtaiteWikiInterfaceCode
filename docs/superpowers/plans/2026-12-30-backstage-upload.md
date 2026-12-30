# Backstage: Upload files

**Spec:** `docs/superpowers/specs/2026-12-30-backstage-design.md` ("Upload files"). The Global Constraints of `2026-12-30-backstage-core-and-categories.md` apply.

**Goal:** the fourth tool, `BackstageUpload`, on the existing core. It replaces the SimpleBatchUpload extension, which was switched off on 2026-12-30.

## Files

| File | Holds |
|---|---|
| `BackstageCore/api.ts` | `api.upload(blob, params)`: gives back the wiki's answer, warnings included; nothing is sent in a dry run |
| `BackstageCore/app.ts` | "file" instead of "page", pictures in the check, which warnings start ticked, time left |
| `BackstageUpload/names.ts` | Clean names, renaming, `MediaWiki:Licenses`, page text |
| `BackstageUpload/prepare.ts` | The real type of a file, JPG to WebP, small picture, SHA-1, files out of dropped folders |
| `BackstageUpload/known.ts` | File types and licenses of the wiki |
| `BackstageUpload/fields.ts` | The cards |
| `BackstageUpload/tool.ts` | Check and run |

## Decisions

| Question | Decision |
|---|---|
| Where the files live | In memory, beside the form. The form only holds text, so it can be copied and saved |
| A file's type | Read from its first bytes, not from its name. A WebP that a browser saved as `.png` gets the right ending |
| Name taken | A warning that starts unticked. Ticking it means Replace. The button counts replacements apart |
| Same picture elsewhere, or deleted before | A warning that starts unticked |
| No source | A warning that starts ticked |
| Name taken on a shared repository | Blocked without `reupload-shared` |
| Warnings the wiki gives while uploading | Taken name, changed name, same picture and empty file stop the row, unless accepted at Check. Others can't be checked before and harm nothing, so they are named in the result |
| No answer to an upload | "Unknown", and the run stops. Checking again finds the file by its content |
| Which tool a page opens | The container may name it (`data-tool`), so `Special:BatchUpload` needs no subpage |

## Tasks

- [x] Core: `upload`, wording, pictures, time left, `data-tool`, with tests
- [x] `names.ts` and `prepare.ts`, with tests
- [x] `tool.ts`, with tests against a small fake wiki
- [x] `fields.ts`, entry, definition, styles
- [x] Local trial: as a sysop and an ordinary user (as cm: tests only), in every theme and at phone size
- [x] Fresh review (two rounds), publishing guide and checklist
