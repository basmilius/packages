import { computed, type ComputedRef, inject, provide, type Ref, unref } from 'vue';
import { type RouteLocationNormalizedLoaded, useRoute as useVueRoute, viewDepthKey } from 'vue-router';
import createRouteProxy from '../internal/createRouteProxy';
import { isInModalKey, modalContextKey, routeOverrideKey } from '../symbol';
import useRoute, { type UseRoute } from './useRoute';

const NOOP = async (): Promise<void> => undefined;

export default function (nameRef: Ref<string> | string): UseNamedRoute {
    const ctx = inject(modalContextKey, null);
    const backgroundAwareRoute = useRoute();
    const liveRoute = useVueRoute();

    // note: While a modal is open, `useRoute()` surfaces the background route,
    //  so a named view declared by a record below the modal's root (e.g. a
    //  form route nested in a tab that renders inside the modal) would never
    //  render: the modal wrapper only renders default views below its root.
    //  Such a view renders from the live modal route instead.
    const isInModal = computed(() => {
        if (ctx === null || !unref(ctx.isModal)) {
            return false;
        }

        const name = unref(nameRef);
        const rootIndex = liveRoute.matched.length - 1 - unref(ctx.depth);
        const index = liveRoute.matched.findIndex(record => !!record.components && name in record.components);

        return index > rootIndex;
    });

    const routeRef = computed<RouteLocationNormalizedLoaded>(() => unref(isInModal) ? liveRoute : backgroundAwareRoute);
    const route = createRouteProxy(routeRef, isInModal, ctx?.promote ?? NOOP);

    const depth = computed(() => unref(routeRef).matched.findIndex(record => !!record.components && unref(nameRef) in record.components));
    const matched = computed(() => unref(routeRef).matched[unref(depth)]);
    const viewKey = computed(() => unref(matched)?.path);

    provide(viewDepthKey, depth);
    provide(routeOverrideKey, routeRef);
    provide(isInModalKey, isInModal);

    return {
        route,
        viewKey
    };
}

type UseNamedRoute = {
    readonly route: UseRoute;
    readonly viewKey: ComputedRef<string | undefined>;
};
