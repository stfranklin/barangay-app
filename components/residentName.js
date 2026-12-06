export function capitalizeName(value) {
  return value
    .toLocaleLowerCase()
    .replace(/(^|[\s'-])([^\s'-])/g, (_, separator, character) => `${separator}${character.toLocaleUpperCase()}`);
}

export function formatResidentName({ surname, firstName, middleName }) {
  const familyName = capitalizeName(surname || '').trim();
  const givenNames = [firstName, middleName]
    .map((part) => capitalizeName(part || '').trim())
    .filter(Boolean)
    .join(' ');

  return [familyName, givenNames].filter(Boolean).join(', ');
}
