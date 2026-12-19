# Netherworld Castle completion setup

The consolidated database changes are in `database/netherworld_castle_completion.sql`. Back up the Supabase project first, review the file, and run it manually in the Supabase SQL Editor. The migration preserves legacy records and disables retired RPG catalog entries rather than deleting them. It does not assign an Emperor.

## Sole Emperor Signet

The only sovereign Signet is exactly:

`NETHERWORLD DOMAIN EMPEROR`

The live member registry must contain one account with that exact Signet before it can be bound. The two similarly named accounts are not automatically converted.

After running the SQL migration:

1. Create a high-entropy one-time secret using a password manager or a secure random generator. Do not send the secret in chat or commit it to the repository.
2. Add it to the Vercel Production environment as `NETHER_EMPEROR_BOOTSTRAP_KEY`, then redeploy.
3. At the Dark Castle Gate, enter the exact canonical Signet and the one-time Founder key. Registration and sovereign binding are performed by the server. Save the private recovery key shown after registration.
4. If an exact Signet account was registered before this protected flow was deployed, restore it with its recovery key and use the Imperial Signet Binding panel in the Chamber of Souls.
5. After successful binding, remove the environment variable and redeploy. The database permanently prevents sovereign transfer or a second Emperor.

A matching public Signet alone never grants authority. The server-side bootstrap secret and database invariants are both required.

## Private correspondence

Private correspondence is separate from the public Community Hall feed. The browser creates an ECDH P-256 key pair, encrypts the private key locally with a passphrase, and uses ECDH + HKDF + AES-GCM to encrypt messages before sending. The server stores public keys and ciphertext only. Members must export and safely retain their encrypted key backup; losing both the local key and backup makes old messages unrecoverable. Compare the displayed recipient fingerprint through a separate trusted channel before sending.

The private correspondence tables are created by the completion SQL migration. Until that migration is run, the feature cannot persist keys or messages.
