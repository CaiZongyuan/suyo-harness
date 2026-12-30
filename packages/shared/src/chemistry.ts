import { Molecule } from "openchemlib";
import type { Compound } from "./scientificFiles.ts";

/** Use the same validation, projection and implicit hydrogen counts in the viewer and agent. */
export function readMolecule(row: Pick<Compound, "source" | "format">) {
  if (!row.source) throw new Error("Missing molecule");
  if ((row.format === "smi" && row.source.length > 1024) || row.source.length > 180000)
    throw new RangeError();
  const molecule =
    row.format === "smi" ? Molecule.fromSmiles(row.source) : Molecule.fromMolfile(row.source);
  if (!molecule.getAllAtoms()) throw new Error("Empty molecule");
  if (molecule.getAllAtoms() > 500) throw new RangeError();
  if (row.format === "sdf") {
    const hasLayout = Array.from({ length: molecule.getAllAtoms() }, (_, index) => index).some(
      (index) =>
        molecule.getAtomX(index) !== molecule.getAtomX(0) ||
        molecule.getAtomY(index) !== molecule.getAtomY(0),
    );
    if (molecule.is3D() || !hasLayout) molecule.inventCoordinates();
  }
  molecule.validate();
  return molecule;
}

export function molecularProperties(molecule: Molecule) {
  const formula = molecule.getMolecularFormula();
  let implicitH = 0;
  for (let index = 0; index < molecule.getAllAtoms(); index++) {
    implicitH += molecule.getImplicitHydrogens(index);
  }
  return {
    formula: formula.formula,
    molarMassGPerMol: Number(formula.relativeWeight.toFixed(3)),
    smiles: molecule.toIsomericSmiles(),
    explicitAtoms: molecule.getAllAtoms(),
    implicitH,
    bonds: molecule.getAllBonds() + implicitH,
  };
}
