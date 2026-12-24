import {runAcceptedOverlay} from "../dice-intake/accepted-overlay-cli";
import {AcceptedOverlayError} from "../dice-intake/accepted-overlay";
import {authenticateCrossBook} from "./activation";
import {revision} from "./evidence";

export function runCrossBook(argv: string[]) {
  return runAcceptedOverlay(argv, {directory: "issue-730", acceptedRevision: revision,
    schema: "cross-book-db-english-run.v1", authenticate: authenticateCrossBook,
    reportFacts: {originalBookVerified: false}});
}

if (require.main === module) {
  try { console.log(JSON.stringify(runCrossBook(process.argv.slice(2)))); }
  catch (error) {
    console.error(error instanceof AcceptedOverlayError
      ? JSON.stringify({...error.result, failedStage: error.stage, error: error.message}) : String(error));
    process.exitCode = 1;
  }
}
