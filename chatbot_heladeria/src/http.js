export class CuerpoMuyGrande extends Error {}

export async function leerCuerpo(req, maximo) {
  const partes = [];
  let total = 0;
  for await (const p of req) {
    total += p.length;
    if (total > maximo) throw new CuerpoMuyGrande("cuerpo demasiado grande");
    partes.push(p);
  }
  return Buffer.concat(partes);
}
