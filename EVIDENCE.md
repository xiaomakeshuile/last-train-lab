# Evidence archive

Each version includes its Box image, read policy, two redacted query bundles, the actual verify and cite outputs, and a separately computed decision. These are synthetic fixtures.

## posted

```json
{
  "sha256": "6b5a090327f707d3102eca2ff2c743923007df45adc3d08b3f9af7f58760a3e0",
  "stateRoot": "sha256-52a4c54d0578928de35864d69d39fd7efa9ca7aae091711a6d3ef67fa97a0321"
}
```

[English receipt](evidence/posted/en.receipt.json) · [Chinese receipt](evidence/posted/zh.receipt.json) · [Decision](evidence/posted/decision.json)

## revised

```json
{
  "sha256": "0fe15b12b51b326bfded6f7ac3a7114114ce74375d0611190f603e5649042e62",
  "stateRoot": "sha256-98ef4de08f820330dbfc31802c8a34839517bd0078be3f1b6a74ab93980371ae"
}
```

[English receipt](evidence/revised/en.receipt.json) · [Chinese receipt](evidence/revised/zh.receipt.json) · [Decision](evidence/revised/decision.json)

## Revised English receipt · verify

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_ff9a0022beca4a9d8ddf5a8a",
  "byteSha256": "0fe15b12b51b326bfded6f7ac3a7114114ce74375d0611190f603e5649042e62",
  "stateRoot": "sha256-98ef4de08f820330dbfc31802c8a34839517bd0078be3f1b6a74ab93980371ae",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

## Revised English receipt · cite

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-6ab86ea8b4eec19477d4677449e1a637a3a03ac92abb80e9693e32f13d195d2e",
  "pack": {
    "byteSha256": "0fe15b12b51b326bfded6f7ac3a7114114ce74375d0611190f603e5649042e62",
    "stateRoot": "sha256-98ef4de08f820330dbfc31802c8a34839517bd0078be3f1b6a74ab93980371ae"
  }
}
```

[Comparison controls](evidence/controls.json) · [Run the checks](README.md#reproduce-the-checks)
