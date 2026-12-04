// Seeds the local Firestore emulator with a few license keys for testing.
// Usage (emulators running): node scripts/seed-emulator.mjs
const base = 'http://127.0.0.1:8080/v1/projects/demo-bee/databases/(default)/documents'
const keys = ['TEST-AAAA-0001', 'TEST-AAAA-0002', 'TEST-AAAA-0003', 'TEST-AAAA-0004', 'TEST-AAAA-0005']

for (const key of keys) {
  const res = await fetch(`${base}/licenseKeys/${key}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({
      fields: {
        key: { stringValue: key },
        used: { booleanValue: false },
        usedBy: { nullValue: null },
        usedAt: { nullValue: null },
        createdAt: { stringValue: new Date().toISOString() },
      },
    }),
  })
  console.log(key, res.ok ? 'OK' : await res.text())
}
