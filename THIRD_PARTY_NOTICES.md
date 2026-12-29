# Third-party notices

The [MIT license](LICENSE) includes the upstream copyright notice and covers this fork's code. Keep it, this file and the license directory together when redistributing the plugin or its source.

| Material | Origin | Terms included here |
| --- | --- | --- |
| Project Explorer code, tests and documentation | [@sbalyakin, v0.1.12](https://github.com/sbalyakin/orca-project-explorer/tree/7c96a0a9798de3dbf12daa9e586d56e6d1beb954) | [MIT](LICENSE) |
| Orca-derived UI references, including the project icon selection and palette | [Orca](https://github.com/stablyai/orca/tree/a00f02cf34e7c0a87f1383e17332879d9230829b), Lovecast Inc. | [MIT](licenses/orca-MIT.txt) |
| Lucide vector shapes in `src/panel/lucide-data.ts` | [lucide-react 0.577.0](https://www.npmjs.com/package/lucide-react/v/0.577.0), Lucide contributors | [ISC](licenses/lucide-ISC.txt) |
| Portions of Lucide derived from Feather | [Feather](https://github.com/feathericons/feather), Cole Bemis | [MIT](licenses/feather-MIT.txt) |
| Geist variable font in `src/panel/font-data.ts` | [Geist](https://github.com/vercel/geist-font), Vercel in collaboration with basement.studio | [SIL Open Font License 1.1](licenses/geist-OFL.txt) |

The unmodified Geist WOFF2 is stored as a data URI. Its SHA-256 is `206f01ed08e05c98a51daa7472331c3c71bbb8c1f9d55ea8c70074f3c528a706`. The font remains under the OFL. The licenses above reproduce the notices accompanying the checked assets.

## Agent identification

Agent names identify compatible tools. The launcher and conversation rows draw neutral text badges locally. The source package and sample images omit the ten vendor glyphs and 33 provider PNGs previously sourced through Orca. The upstream code license alone did not establish permission to redistribute each mark. Names and trademarks remain with their respective owners. No endorsement is implied.

## Bot mascots

The 20 built-in Bot pictures in [mascot-data.ts](src/panel/mascot-data.ts) are the unmodified base WebP images from [Orca v1.4.318, src/shared/bot-mascots](https://github.com/stablyai/orca/tree/a00f02cf34e7c0a87f1383e17332879d9230829b/src/shared/bot-mascots), Lovecast Inc., under the [Orca MIT license](licenses/orca-MIT.txt). The [generator](build.py) encodes the reviewed files inline for offline use. The SHA-256 of the sorted filename, NUL, file bytes and NUL sequence is `23bd5787533151d4b3ecf10c89c2b68164f53fd4c02456d1c02923cc12e14b56`. No user uploads are included.

## Native Agent labels and states

The display names in [agents.ts](src/panel/agents.ts) follow Orca v1.4.326’s [Agent catalog](https://github.com/stablyai/orca/blob/v1.4.326/src/shared/agent-launch/catalog/tui-agent-display-names.ts) and [status aliases](https://github.com/stablyai/orca/blob/v1.4.326/src/shared/agent-status/presentation/agent-type-label.ts). Status mapping uses its [Agents list verdicts](https://github.com/stablyai/orca/blob/v1.4.326/src/shared/agent-status/presentation/agent-list-status.ts), [turn outcomes](https://github.com/stablyai/orca/blob/v1.4.326/src/shared/agent-status/lifecycle/agent-main-agent-verdict.ts) and [sidebar status](https://github.com/stablyai/orca/blob/v1.4.326/src/shared/worktree/row-display/worktree-status-rollup.ts). Copyright Lovecast Inc., [MIT license](licenses/orca-MIT.txt).

## Orca source mapping

The v0.1.12 base described several UI algorithms using compiled bundle names. The links below identify the corresponding public MIT sources from [Orca v1.4.304](https://github.com/stablyai/orca/tree/4bc25c26e6925c18d440acee96522eb1917e4468). They document functional provenance. The fork adapts the algorithms to the metadata available through the CLI.

| Workspace Explorer files | Corresponding public sources |
| --- | --- |
| `src/repo-mark.ts` | [Monogram candidates](https://github.com/stablyai/orca/blob/4bc25c26e6925c18d440acee96522eb1917e4468/src/shared/repository/appearance/repo-monogram.ts), [letter sanitization](https://github.com/stablyai/orca/blob/4bc25c26e6925c18d440acee96522eb1917e4468/src/shared/repository/appearance/repo-icon.ts), [assignment and grouping](https://github.com/stablyai/orca/blob/4bc25c26e6925c18d440acee96522eb1917e4468/src/shared/repository/appearance/repo-mark-appearance.ts), [repository mark](https://github.com/stablyai/orca/blob/4bc25c26e6925c18d440acee96522eb1917e4468/src/renderer/src/components/repo/RepoMark.tsx) |
| `src/panel/mark.ts`, `src/panel/group-color.ts` | [Palette, normalization and contrast](https://github.com/stablyai/orca/blob/4bc25c26e6925c18d440acee96522eb1917e4468/src/shared/repository/appearance/repo-badge-color.ts), [font scaling](https://github.com/stablyai/orca/blob/4bc25c26e6925c18d440acee96522eb1917e4468/src/shared/repository/appearance/repo-monogram.ts) |
| `src/panel/icons.ts`, `src/panel/style.ts` | [Badge layout](https://github.com/stablyai/orca/blob/4bc25c26e6925c18d440acee96522eb1917e4468/src/renderer/src/components/repo/RepoBadgeLabel.tsx), [icon definitions](https://github.com/stablyai/orca/blob/4bc25c26e6925c18d440acee96522eb1917e4468/src/renderer/src/components/repo/repo-icon.tsx) |
| `src/apptheme.ts` | [Sidebar tint limits](https://github.com/stablyai/orca/blob/4bc25c26e6925c18d440acee96522eb1917e4468/src/shared/sidebar-list/appearance/left-sidebar-appearance.ts), [renderer appearance](https://github.com/stablyai/orca/blob/4bc25c26e6925c18d440acee96522eb1917e4468/src/renderer/src/app-shell/appearance/left-sidebar-appearance.ts) |

The [v1.4.304 LICENSE](https://github.com/stablyai/orca/blob/4bc25c26e6925c18d440acee96522eb1917e4468/LICENSE) matches the included Orca license byte for byte.

## Asset regeneration

Run `ORCA_SRC=/path/to/orca python3 build.py` only when updating assets. The following inputs come from [Orca v1.4.318](https://github.com/stablyai/orca/tree/a00f02cf34e7c0a87f1383e17332879d9230829b) and the package selected by its lockfile. The generator parses icon data without evaluating JavaScript.

| Input | Verified digest |
| --- | --- |
| `src/renderer/src/components/repo/repo-icon.tsx` | SHA-256 `874382e423caf09c05f2c75b838bc7996f8d3a145b8585f181175d16684d13aa` |
| `src/renderer/src/assets/fonts/Geist-Variable.woff2` | SHA-256 as listed above |
| [lucide-react 0.577.0 npm archive](https://registry.npmjs.org/lucide-react/-/lucide-react-0.577.0.tgz) | SHA-512 (base64) `4LjoFv2eEPwYDPg/CUdBJQSDfPyzXCRrVW1X7jrx/trgxnxkHFjnVZINbzvzxjN70dxychOfg+FTYwBiS3pQ5A==` |
| Two Lucide module indexes and 58 icon modules | SHA-256 `0be0e39f06e6784f35bcfe721ce97e8a797b7f0ba737ff2ed9e5887d88a9d6b6` |

The combined digest uses paths relative to `dist/esm`, sorted lexically. Hash each UTF-8 path, NUL, original file bytes and NUL in sequence. All 60 files were compared with the verified archive.
