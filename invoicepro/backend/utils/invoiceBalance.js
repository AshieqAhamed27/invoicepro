// Invoice.amount already includes tax. A stored zero deduction is meaningful.
module.exports = function invoiceBalance(invoice) {
    const gross = Number(invoice.amount ?? invoice.total ?? 0);
    const withheld = Number(invoice.tds?.amount ?? invoice.tdsAmount ?? 0);
    if (!Number.isFinite(gross) || !Number.isFinite(withheld) || withheld < 0) return NaN;
    return Math.max(0, Number((gross - withheld).toFixed(2)));
};
