import { execFileSync } from "node:child_process";
const staged = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"], {encoding:"utf8"}).split("\0");
const sensitive = /(?:^|\/)(?:\.env(?:\..*)?|credentials\.json|token\.json|client_secret.*\.json|(?:statements|private-data|backups)\/.*)|\.(?:csv|xlsx?|pdf|p12|pem|key)$/i;
if (staged.some(path => sensitive.test(path))) {
  console.error("Potential financial data or credentials staged. Unstage private files. Use synthetic fixtures generated in tests.");
  process.exitCode = 1;
}
