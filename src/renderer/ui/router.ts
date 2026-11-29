import { notify, ROUTES, state, type Route } from './store.js';

export function navigate(route: Route): void {
  if (location.hash !== `#/${route}`) location.hash = `#/${route}`;
  else {
    state.route = route;
    notify();
  }
}

export function routeFromHash(): Route {
  const name = location.hash.replace(/^#\/?/, '');
  return (ROUTES as string[]).includes(name) ? (name as Route) : 'portfolio';
}
