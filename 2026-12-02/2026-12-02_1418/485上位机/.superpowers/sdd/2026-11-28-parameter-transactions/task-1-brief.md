### Task 1: Compile an Authoritative Execution Registry

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/tools/generate-protocol-library.mjs`
- Create: `D:/ChatGPT/485上位机/src/desktop/Protocols/parameter-execution-registry.json`
- Modify: `D:/ChatGPT/485上位机/界面方案D/tests/protocol-baseline.test.mjs`

**Interfaces:**
- Produces registry records with `id`, `protocol`, `profileId`, `address`, `access`, `dataType`, `endian`, `scale`, `offset`, `range`, `risk`, `validationStatus`, `productionEnabled`.

- [ ] **Step 1: Add a failing generated-registry test**

```js
test('host parameter registry contains only explicitly encodable definitions', async () => {
  const rows = JSON.parse(await readFile(hostRegistry, 'utf8'));
  assert.equal(rows.every(row => row.id && row.address && row.encoding), true);
  assert.equal(rows.some(row => row.productionEnabled === true), false);
});
```

- [ ] **Step 2: Verify RED**

Run: `node --test tests/protocol-baseline.test.mjs`

- [ ] **Step 3: Extend the generator**

Parse only explicit forms such as `0.1`, `raw-50`, integer range text, and named enums. Mark ambiguous scale/range as `encoding.complete=false`; never infer missing units. Write JSON with stable key ordering.

- [ ] **Step 4: Regenerate and test**

Run:

```powershell
node tools/generate-protocol-library.mjs
node --test tests/protocol-baseline.test.mjs
```

Expected: PASS and no generated row is production enabled.
