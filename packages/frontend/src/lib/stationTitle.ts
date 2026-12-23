import { withoutLines } from '@/map/cta';

/** "Northbrook" → "Northbrook Station"; names already ending in Station stay as they are */
export const stationTitle = (fullName: string) => {
  const name = withoutLines(fullName);
  return /station$/i.test(name) ? name : `${name} Station`;
};
