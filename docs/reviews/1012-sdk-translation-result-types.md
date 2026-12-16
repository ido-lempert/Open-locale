# SDK key and translation result types

## Developer
Declare the stored translation row and the key results returned by the existing
SDK methods. The list result includes counts; create does not. Use the actual
wire types for timestamps (strings), version, identity and nullable row data.
No runtime projection or server response validation was added.

## Product
A TypeScript caller can read a key, pick the target locale's translation and
pass its version and row ID to a conditional save without writing a cast.
This does not add a new endpoint or change what requests or responses contain.

## Designer
No UI change. The SDK README distinguishes compile-time types from runtime
validation.

## Security
No access, disclosure, redirect, network or credential changes. Types describe
existing data; they are not proof of authorization or data freshness.

## QA/integration
The new compile-only consumer test fails on the old declarations: three expected
type errors are unused because the methods return `any`. The corrected public
package entry and workspace declarations pass strict compilation. In real
PostgreSQL/HTTP, 922 SDK checks pass, including comparison of the declared
fields with create/list/save JSON and nullable plural data. REST docs match
139 routes. Five reviews complete before commit; no coverage promotion.
