---
name: ui-review
description: Review rendered Spellbook UI changes for layout, bilingual readability and interaction before handoff. Use for frontend visual or usability checks, including explicit visual acceptance. Skip for non-UI work.
---

# Review an affected flow

Follow [UI review](../../../docs/feature-workflow.md#ui-review) and the
[validation matrix](../../../AGENTS.md#validation-and-conditional-references).

1. Name the page, user goal, primary action, what should stand out first and
   what can stay secondary. Preserve explicit constraints and reserved sign-off.
   Compare two plausible placements against nearby screens. Choose one and
   explain the tradeoff.
2. Open the permitted local preview in an isolated browser with synthetic
   content. Record the revision, route, setup and steps to reach the state.
   Include a long label and relevant variants such as empty results or a
   retained selection. Keep captures local and private.
3. Run the checks below. Compare desktop and phone screenshots side by side.
   If a problem appears, adjust within scope and repeat the same steps at the
   failing size and adjacent widths. Compare before and after. Report defects
   outside the assignment without changing unrelated behavior.

## Checks

- In **English and Chinese**, set the viewport to **320, 390, 820, 1000 and
  1440 CSS px** wide. Check the initial and changed states. In the page console
  compare `document.documentElement.scrollWidth` with
  `document.documentElement.clientWidth`. Investigate excess width. Inspect
  wrapping, clipping, overlaps, reading order and action reachability even
  when widths match. Distinguish intentional inner scrolling from page overflow.
- Use Tab and Shift+Tab. Check order, visible focus and access to every action.
  Activate buttons separately with Enter and Space, links with Enter. Check
  one effect per activation and a sensible focus destination after changes
  or dismissal.
- On a touch viewport confirm `matchMedia("(hover: none)").matches`. Without
  hovering, find and tap each action. Check that adjacent targets are distinct
  and scrolling still lets the user reach them.
- For a row or card with a secondary control, record both effects separately.
  Exercise the child by keyboard and tap. Verify its effect once and no parent
  navigation, expansion or selection. Then activate the parent independently
  to prove it still works.

## Asynchronous interactions

For the affected flow, delay independent browser requests one at a time and in
relevant combinations. Observe the page while requests are pending and as they
settle. Run the checks that apply to the affected flow.

- On cold start, check loading, empty and error states. On refresh of the
  same entity, keep usable content, selections and focus in place. Check for
  unnecessary page-wide loading banners or an unmounted list.
- Switch entities while a response is pending. Check that old content clears
  or stays tied to its original entity and that a late response cannot populate
  the new entity's view.
- Exercise incremental edits during refresh, including repeated actions where
  supported. Inspect network requests to verify that deletion reuses still-valid
  row data and that incremental loading fetches only missing data. Check that a
  refetch cannot restore the removed row, that the remaining list stays mounted
  and that focus lands somewhere usable.
- Fail one request while others succeed. Check that the error and retry match
  the failed operation and that usable content remains available. For actions
  that require complete data, such as copying a full list, check for clear
  feedback when data is missing or a request fails. Any partial output must be
  explicitly identified. Verify that the action is available and produces the
  expected complete result once the missing data loads.

Record the delayed or failed requests, order, actions and expected outcomes
using synthetic fixtures. Add a focused browser regression when existing
coverage would miss the timing-dependent failure.

## Example and handoff

Try a synthetic search result with “Open spell details” / “打开法术详情”
and a separate “Save to spellbook” / “保存到法术书” button inside the row.
Start unsaved. Save, verify the saved state and unchanged details view, then
open details from the title. Reset before each input method.

Report each affected page, design reason and replay steps. Group identical
results by language, width, state and input. List failures with expected and
observed effects. Mark untested combinations and reasons explicitly, and
explain inapplicable checks. Identify fixtures and emulation limits. Keep a
requested visual preview available for the user's decision before merge.
