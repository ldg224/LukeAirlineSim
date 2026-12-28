// The routes the player has now. One that was closed stays in save.routes with the moment it was closed, because its past flights, fares and results still need it.
export const openRoutes = (save) => save.routes.filter((r) => !r.closed);
export const isClosed = (save, id) => save.routes.some((r) => r.id === id && r.closed);
export const reopened = (routes, ids) => (routes.some((r) => r.closed && ids.has(r.id)) ? routes.map(({ closed, ...r }) => (closed && !ids.has(r.id) ? { ...r, closed } : r)) : routes);
