/** "Northbrook" → "Northbrook Station"; names already ending in Station stay as they are */
export const stationTitle = (name: string) => (/station$/i.test(name) ? name : `${name} Station`);
