import { type Ref, unref } from 'vue';
import type { RouteLocationNormalizedLoaded } from 'vue-router';
import type { UseRoute } from '../composable/useRoute';

// note: Proxy (not a Ref) so the object can be used directly in templates
//  without auto-unwrapping stripping our extras. All route properties flow
//  through `routeRef.value` to keep reactivity tracking intact in templates,
//  computeds, and watchers.
export default function createRouteProxy(
    routeRef: Ref<RouteLocationNormalizedLoaded>,
    isModalRef: Ref<boolean>,
    promote: () => Promise<void>
): UseRoute {
    return new Proxy({} as UseRoute, {
        get(_target, key) {
            if (key === 'isModal') {
                return unref(isModalRef);
            }

            if (key === 'promote') {
                return promote;
            }

            return (unref(routeRef) as unknown as Record<PropertyKey, unknown>)[key];
        },
        has(_target, key) {
            if (key === 'isModal' || key === 'promote') {
                return true;
            }

            return key in unref(routeRef);
        },
        ownKeys(_target) {
            return [...Reflect.ownKeys(unref(routeRef)), 'isModal', 'promote'];
        },
        getOwnPropertyDescriptor(_target, key) {
            if (key === 'isModal') {
                return {configurable: true, enumerable: true, value: unref(isModalRef)};
            }

            if (key === 'promote') {
                return {configurable: true, enumerable: true, value: promote};
            }

            return Object.getOwnPropertyDescriptor(unref(routeRef), key);
        }
    });
}
