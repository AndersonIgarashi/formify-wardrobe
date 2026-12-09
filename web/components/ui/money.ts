const EUROS = new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR" });

export const formatMoney = (cents: number) => EUROS.format(cents / 100);
