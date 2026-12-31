// What one passenger weighs with their bags, in kilograms.
export const personWeight = ({ cargo }) => cargo.personKg + cargo.bagsPerPerson * cargo.bagKg;
