const m = /^\/screen\/([A-Za-z]{4})\/?$/.exec(location.pathname);

/** Room code when this tab is a Big Screen (/screen/CODE), else null. Fixed for the life of the page. */
export const screenCode: string | null = m ? m[1].toUpperCase() : null;
