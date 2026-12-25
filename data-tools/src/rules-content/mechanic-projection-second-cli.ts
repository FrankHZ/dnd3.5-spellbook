import {main} from "./mechanic-projection-cli";

if (require.main === module) main(process.argv.slice(2), "second");
