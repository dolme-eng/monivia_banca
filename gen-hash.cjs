const bcrypt = require('bcryptjs');

async function main() {
  const hash = await bcrypt.hash('[REDACTED]', 12);
  const match = await bcrypt.compare('[REDACTED]', hash);
  console.log('Hash:', hash);
  console.log('Verify:', match);
  console.log();
  console.log(`UPDATE "User" SET "hashedPassword" = '${hash}' WHERE email = 'admin@monivia.it';`);
}

main();
