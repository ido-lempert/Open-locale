// A bounded printf subset for QA and offline pseudo-localization: string and
// numeric conversions, optional width, plus positional or named arguments.
// Consume an escaped percent pair before attempting to read an argument.
exports.PRINTF_TOKEN_SOURCE = String.raw`%%|%(?:\([^()%\r\n]+\)|[1-9]\d*\$)?\d*[sdif]`;
exports.unnumberedPrintfArguments = tokens => tokens.filter(token => /^%\d*[sdif]$/.test(token));
