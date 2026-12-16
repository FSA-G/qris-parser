# Changelog

## 0.1.0

First release / Rilis pertama.

- `parse`, `safeParse`: decode QRIS and EMVCo merchant-presented payloads, including the national QRIS template (NMID, criteria), acquirer GUI, PAN and NNS, amount, tip or fee, additional data, language and unreserved templates.
- `validate`, `isValid`: EMVCo MPM v1.1 rules as errors, QRIS conventions as warnings, with stable codes and messages in English and Indonesian.
- `toDynamic`, `toStatic`: convert between static and dynamic QRIS without touching other data objects.
- `build`: make a payload from plain fields.
- `crc16`, `withCrc`, `verifyCrc`, `decodeTlv`, `encodeTlv`, `formatAmount`, `formatPercentage`, `describeMerchantChannel`.
- `qris-parser` command line tool.
