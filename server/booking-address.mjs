const fields = { zip_code:15, street:150, street_number:25, neighborhood:100, city:100, state:2, country:3 };
const invalid = () => Object.assign(new Error("BOOKING_ADDRESS_INVALID"), { code:"BOOKING_ADDRESS_INVALID", status:400 });

export function validateHolderAddress(input) {
  if (input == null) return null;
  if (typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some(key => !Object.hasOwn(fields,key))) throw invalid();

  const address = {};
  for (const [key,limit] of Object.entries(fields)) {
    const value = input[key] ?? "";
    if (typeof value !== "string" || /[\u0000-\u001f\u007f]/u.test(value) || value.trim().length > limit)
      throw invalid();
    address[key] = value.trim();
  }
  if (!Object.entries(address).some(([key,value]) => key !== "country" && value)) return null;

  address.country = (address.country || "BRA").toUpperCase();
  address.state = address.state.toUpperCase();
  if (Object.values(address).some(value => !value) ||
      !/^[A-Z]{3}$/.test(address.country) || !/^[A-Z]{2}$/.test(address.state)) throw invalid();
  if (address.country === "BRA") {
    if (!/^\d{5}-?\d{3}$/.test(address.zip_code)) throw invalid();
    address.zip_code = address.zip_code.replace("-", "");
  }
  return address;
}
