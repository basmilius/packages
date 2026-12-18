import { BaseResponse, Paginated } from '@basmilius/http-client';
import { computed, type ComputedRef, type MultiWatchSources, ref, type Ref, unref, watch } from 'vue';
import { ForbiddenException, HandledException, UnauthorizedException, UnresolvedDependencyException } from '../error';
import useDebouncedRef from './useDebouncedRef';
import useLoaded from './useLoaded';
import usePagination from './usePagination';

const DEFAULT_PAGE = 1;
const DEFAULT_SEARCH_DEBOUNCE_MS = 300;

export type DataTableSortDirection = 'asc' | 'desc';

export type DataTableSort = {
    readonly direction: DataTableSortDirection;
    readonly field: string;
};

export type DataTableQuery<TFilter> = {
    readonly filters: TFilter;
    readonly limit: number;
    readonly offset: number;
    readonly search: string;
    readonly sort: DataTableSort | null;
};

export type DataTableFetcher<TItem, TFilter> = (query: DataTableQuery<TFilter>) => Promise<BaseResponse<Paginated<TItem>> | false>;

export type DataTablePreloadContext<TFilter> = {
    readonly filters: Ref<TFilter>;
    readonly search: Ref<string>;
};

export type DataTablePreload<TFilter> = (context: DataTablePreloadContext<TFilter>) => void | Promise<void>;

export type UseDataTableOptions<TItem, TFilter> = {
    readonly dependencies?: MultiWatchSources;
    readonly fetcher: DataTableFetcher<TItem, TFilter>;
    readonly filters?: TFilter;
    readonly perPage?: number;

    /**
     * Runs once before the very first fetch. While it is pending the table stays in
     * its loading state and every fetch is held back, so setting up an initial filter
     * (through the provided `filters` ref) results in a single load instead of a
     * throwaway fetch followed by a filtered one.
     */
    readonly preload?: DataTablePreload<TFilter>;
    readonly search?: string;
    readonly searchDebounceMs?: number;
    readonly sort?: DataTableSort | null;
};

export type UseDataTable<TItem, TFilter> = {
    readonly displayEmpty: Ref<boolean>;
    readonly error: Ref<unknown>;
    readonly filters: Ref<TFilter>;
    readonly isLoading: ComputedRef<boolean>;
    readonly items: Ref<TItem[]>;
    readonly limits: Ref<number[]>;
    readonly page: Ref<number>;
    readonly perPage: Ref<number>;
    readonly search: Ref<string>;
    readonly sort: Ref<DataTableSort | null>;
    readonly total: Ref<number>;

    /**
     * Fetches the current page again without entering the loading state, so the rows stay
     * on screen while they update. A failure keeps the rows and leaves `error` untouched.
     */
    refresh(): Promise<void>;
    reload(): Promise<void>;
    setPage(num: number): void;
    setPerPage(num: number): void;
    setSort(sort: DataTableSort | null): void;
    setTotal(num: number): void;
    toggleSort(field: string): void;
};

export default function <TItem, TFilter = Record<string, unknown>>(options: UseDataTableOptions<TItem, TFilter>): UseDataTable<TItem, TFilter> {
    const {
        fetcher,
        dependencies = [],
        preload
    } = options;

    const defaults = options.filters ?? ({} as TFilter);

    const {
        isLoading: loadedIsLoading,
        loaded
    } = useLoaded();

    const isPreloading = ref(preload !== undefined);
    const isLoading = computed(() => unref(isPreloading) || unref(loadedIsLoading));

    const {
        limits,
        page,
        perPage,
        total,
        setPage,
        setPerPage,
        setTotal
    } = usePagination();

    if (options.perPage !== undefined) {
        setPerPage(options.perPage);
    }

    const displayEmpty = ref(false);
    const error = ref<unknown>(null);
    const isFirstLoad = ref(true);
    const items = ref<TItem[]>([]) as Ref<TItem[]>;

    const search = ref(options.search ?? '');
    const filters = ref({...defaults}) as Ref<TFilter>;
    const sort = ref(options.sort ?? null) as Ref<DataTableSort | null>;

    const debouncedSearch = useDebouncedRef(search, options.searchDebounceMs ?? DEFAULT_SEARCH_DEBOUNCE_MS);

    // note(Bas): monotonic request id so a slow, superseded response can't
    //  overwrite the result of a newer fetch after rapid filter changes.
    let latestRequest = 0;

    async function fetch(): Promise<void> {
        await load(false);
    }

    async function refresh(): Promise<void> {
        // note(Bas): a refresh would supersede the running load, and a silent failure would
        //  then leave the rows of the previous query on screen without an error.
        await load(!unref(loadedIsLoading));
    }

    async function load(isSilent: boolean): Promise<void> {
        if (unref(isPreloading)) {
            return;
        }

        const request = ++latestRequest;
        const _page = unref(page);
        const _perPage = unref(perPage);

        if (!isSilent) {
            error.value = null;
        }

        try {
            const query: DataTableQuery<TFilter> = {
                offset: (_page - 1) * _perPage,
                limit: _perPage,
                search: unref(debouncedSearch),
                filters: filters.value,
                sort: sort.value
            };

            const response = await (isSilent ? fetcher(query) : loaded(fetcher)(query));

            if (request !== latestRequest || response === false) {
                return;
            }

            error.value = null;

            if (isFirstLoad.value) {
                isFirstLoad.value = false;

                if (response.data.items.length === 0) {
                    displayEmpty.value = true;
                }
            } else if (response.data.items.length > 0) {
                displayEmpty.value = false;
            }

            items.value = response.data.items;
            setTotal(response.data.total);
        } catch (err) {
            if (err instanceof UnresolvedDependencyException) {
                return;
            }

            if (err instanceof ForbiddenException || err instanceof UnauthorizedException || err instanceof HandledException) {
                throw err;
            }

            if (request !== latestRequest || isSilent) {
                return;
            }

            error.value = err;
        }
    }

    watch([page, perPage, ...dependencies], fetch, {immediate: true});

    watch([debouncedSearch, filters, sort], () => {
        if (page.value !== DEFAULT_PAGE) {
            setPage(DEFAULT_PAGE);
        } else {
            fetch();
        }
    }, {deep: true});

    if (preload !== undefined) {
        void Promise.resolve()
            .then(() => preload({filters, search}))
            .catch(() => {})
            .finally(() => {
                isPreloading.value = false;
                void fetch();
            });
    }

    function setSort(value: DataTableSort | null): void {
        sort.value = value;
    }

    function toggleSort(field: string): void {
        const current = sort.value;

        if (current === null || current.field !== field) {
            sort.value = {field, direction: 'asc'};
        } else if (current.direction === 'asc') {
            sort.value = {field, direction: 'desc'};
        } else {
            sort.value = null;
        }
    }

    return {
        displayEmpty,
        error,
        filters,
        isLoading,
        items,
        limits,
        page,
        perPage,
        search,
        sort,
        total,

        refresh,
        reload: fetch,
        setPage,
        setPerPage,
        setSort,
        setTotal,
        toggleSort
    };
}
