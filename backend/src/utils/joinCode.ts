import crypto from 'crypto';
import { Household } from '../models/Household';

const JOIN_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export const createUniqueJoinCode = async (): Promise<string | null> => {
  for (let attempt = 0; attempt < 10; attempt++) {
    const joinCode = Array.from(
      { length: 6 },
      () => JOIN_CODE_ALPHABET[crypto.randomInt(JOIN_CODE_ALPHABET.length)]
    ).join('');
    if (!(await Household.exists({ joinCode }))) {
      return joinCode;
    }
  }
  return null;
};
