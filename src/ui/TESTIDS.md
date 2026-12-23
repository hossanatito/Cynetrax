# Test ids in the panel

`<field>` is a field id such as `f1`. `<column>` is a field id, `__page_url` or `__page_number`.

| Place | Ids |
| --- | --- |
| Tabs | `tab-extract`, `tab-recipes`, `tab-history` |
| Any place | `problem` (an action failed), `confirm-delete`, `cancel-delete` |
| Site access | `grant-access`, `no-page` (address unknown), `unsupported`, `site-name`, `site-menu` then `remove-access`, `frame-notice`, `grant-frame`, `start-here` (picks are in another tab) |
| Start | `start-picking`, `cancel-picking`, `site-recipes`, `recipe-run-<recipe id>`, `unfinished`, `resume-unfinished` |
| Items | `item-count` ("20 items matched"; the bare number is in `data-count`), `mode-pick`, `mode-remove`, `mode-add`, `pick-error`, `columns`, `field-<field>`, `field-name-<field>`, `field-remove-<field>`, `companion-<field>-<kind>`, `sample`, `undo`, `reset`, `done-picking` |
| Next page | `next-candidate` (one per suggestion, best first; `data-selected="true"` when chosen), `next-scroll`, `next-none`, `pick-next`, `next-error`, `back-to-items` |
| Limits | `limit-pages`, `limit-rows`, `range-from`, `range-to`, `delay-min`, `delay-max` (seconds), `limit-error`, `start-run` |
| Run | `row-count` ("40 rows"; the bare number is in `data-count`), `phase`, `pages` (chart of rows per page, from the second page on once a run has ended), `page-count`, `duplicate-count`, `row-limit`, `pause`, `stop` |
| Paused | `paused`, `pause-reason`, `resume`, `finish` (end without resuming), `continue-anyway` and `pick-again` (far fewer items than last time) |
| Result | `stop-reason`, `duplicates-toggle` (only when there are duplicates), `export-xlsx`, `export-csv`, `copy`, `export-status`, `recipe-name`, `save-recipe`, `recipe-status`, `new-run` |
| Table | `sheet`, `column-name-<column>`, `column-type-<column>` (`auto`, `text`, `number`, `date`), `column-menu-<column>` then `column-left-<column>`, `column-right-<column>`, `column-delete-<column>`; `column-restore-<column>` |
| Recipes | `recipe-list`, `recipe-<recipe id>`, `recipe-run-<recipe id>`, `recipe-menu-<recipe id>` then `recipe-run-here`, `recipe-rename`, `recipe-export`, `recipe-delete`; `recipe-new-name`, `import-recipe`, `recipe-file` (the file input), `import-error`, `recipes-status`, `no-recipes` |
| History | `history-list`, `run-<run id>`, `run-status` (only when running or paused), `run-open-<run id>`, `run-show` (the run going on), `run-resume-<run id>`, `run-menu-<run id>` then `run-delete`; `no-history` |

Notes for tests

- The table only holds the rows in view (`role="row"`, `role="cell"`). Use `row-count` for totals.
- Column and field names are saved on Enter or when the box is left.
- During a run the table shows the newest 300 rows.
- `limit-pages`, the range and the delay are not shown when `next-none` is chosen.
- Reach items that share an id across places through the open tab: Extract stays in the page, hidden, under the other tabs.
