# Data

`common-passwords.txt`: the 10,000 most common passwords of 10 to 128 characters, which nobody may choose (`src/auth/weak-passwords.ts`). Each line is the first 8 characters of the base64url SHA-256 of a password in lower case: the list holds words that do not belong in a repository, and nothing else needs to read it.

Made from [SecLists](https://github.com/danielmiessler/SecLists) (MIT), `Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt` at commit `54e5fdd3b16b85429a6457dadb9aaa551666fbc4` (SHA-256 `424a3e03a17df0a2bc2b3ca749d81b04e79d59cb7aeec8876a5a3f308d0caf51`), with `node scripts/data/common-passwords.mjs <that file>` in the root of the repository. Make it anew when `PASSWORD_LENGTH` changes.
