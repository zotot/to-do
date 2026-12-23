// Pages simplifiées reprenant la structure des pages produit Amazon.
export const page = ({ asin = "B000000001", title = "Casque &amp; micro", body = "" } = {}) => `<!doctype html><html><head><title>x</title></head><body>
<span id="productTitle" class="a-size-large"> ${title} </span>
<input type="hidden" id="ASIN" name="ASIN" value="${asin}">${body}</body></html>`;
export const form = (amount, code) => `<input type="hidden" name="items[0.base][customerVisiblePrice][amount]" value="${amount}">
<input type="hidden" name="items[0.base][customerVisiblePrice][currencyCode]" value="${code}">`;
export const core = (inner) => `<div id="corePriceDisplay_desktop_feature_div" class="celwidget">${inner}</div>`;
export const ship = (v) => `<span data-csa-c-type="element" data-csa-c-delivery-price="${v}" data-csa-c-x="1"></span>`;
