import { computed, inject, shallowRef, unref } from 'vue';
import { type RouteLocationNormalizedLoaded, useRoute as useVueRoute } from 'vue-router';
import createRouteProxy from '../internal/createRouteProxy';
import { isInModalKey, modalContextKey, routeOverrideKey } from '../symbol';

// note: `isModal` comes from the `RouteLocationNormalizedLoaded` augmentation
//  (see `augmentations.ts`); only `promote()` is unique to this composable.
export type UseRoute = RouteLocationNormalizedLoaded & {
    promote(): Promise<void>;
};

const FALSE_REF = shallowRef(false);
const NOOP = async (): Promise<void> => undefined;

export default function (): UseRoute {
    const override = inject(routeOverrideKey, null);
    const ctx = inject(modalContextKey, null);
    const isModalRef = inject(isInModalKey, FALSE_REF);
    const raw = useVueRoute();

    const routeRef = computed<RouteLocationNormalizedLoaded>(() => {
        // note: Inside a Background/ModalProvider subtree — use the
        //  explicit override so background-tree components see the
        //  background route and modal-wrapper components see the modal
        //  route, independent of the router's live currentRoute.
        if (override !== null) {
            return unref(override) as RouteLocationNormalizedLoaded;
        }

        // note: Outside any provider (top-level layouts) — surface the
        //  background route while a modal is open so layout-level
        //  `:key`s stay stable across opens/closes.
        if (ctx !== null && unref(ctx.isModal)) {
            const bg = unref(ctx.backgroundRoute);

            if (bg !== null) {
                return bg as RouteLocationNormalizedLoaded;
            }
        }

        return raw;
    });

    const promote = ctx !== null ? ctx.promote : NOOP;

    return createRouteProxy(routeRef, isModalRef, promote);
}
