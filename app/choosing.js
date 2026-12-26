// Choosing several rows of a list on a phone, where a table's column of tick boxes doesn't fit. The page keeps which are chosen, and hears the same data-pick and data-pick-all as from its table.
export const chooseButton = '<button type="button" class="button net-choose" data-choosing aria-pressed="false">Choose Several</button>';
export const pickAllRow = (text, on) => `<label class="tick net-every"><input type="checkbox" data-pick-all ${on ? 'checked' : ''}>${text}</label>`;
export const pickRow = (id, name, on) => `<label class="net-pick"><input type="checkbox" data-pick="${id}" aria-label="Choose ${name}" ${on ? 'checked' : ''}></label>`;
