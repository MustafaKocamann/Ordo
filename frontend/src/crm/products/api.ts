import { useMutation, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { api, useRefreshAll } from "../../api";
import { centsToInput, toCents } from "../../format";
import { MAX_VALUE_CENTS, MONEY } from "../deals/api";

export type ProductRow = {
  id: number;
  name: string;
  description: string | null;
  unit_price_cents: number;
  archived: boolean;
};

export type Product = ProductRow & {
  created_at: string;
  created_by_name: string | null;
};

/** The table's filter, kept in the address as ?show=. */
export type Show = "active" | "archived" | "all";

export function readShow(value: string | null): Show {
  return value === "archived" || value === "all" ? value : "active";
}

export function shows(p: ProductRow, show: Show): boolean {
  return show === "all" || p.archived === (show === "archived");
}

export const productSchema = z.object({
  name: z.string().trim().min(1, "Enter a name"),
  description: z.string(),
  // The same money rules and limit as a deal's value.
  unit_price: z
    .string()
    .trim()
    .min(1, "Enter a unit price")
    .refine((v) => v === "" || MONEY.test(v), "Enter an amount of $0 or more")
    .refine(
      (v) => !MONEY.test(v) || toCents(v) <= MAX_VALUE_CENTS,
      "Enter an amount up to $100 billion",
    ),
  archived: z.boolean(),
});

export type ProductForm = z.infer<typeof productSchema>;

export const emptyProduct: ProductForm = {
  name: "",
  description: "",
  unit_price: "",
  archived: false,
};

export function productToForm(p: Product): ProductForm {
  return {
    name: p.name,
    description: p.description ?? "",
    unit_price: centsToInput(p.unit_price_cents),
    archived: p.archived,
  };
}

export function productToApi(f: ProductForm) {
  return {
    name: f.name,
    description: f.description,
    unit_price_cents: toCents(f.unit_price),
    archived: f.archived,
  };
}

export const useProducts = () =>
  useQuery({
    queryKey: ["products"],
    queryFn: () => api.get<ProductRow[]>("/products"),
  });

export const useProduct = (id: number) =>
  useQuery({
    queryKey: ["products", id],
    queryFn: () => api.get<Product>(`/products/${id}`),
  });

export function useSaveProduct(id?: number) {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: (form: ProductForm) =>
      id
        ? api.put<Product>(`/products/${id}`, productToApi(form))
        : api.post<Product>("/products", productToApi(form)),
    onSuccess: refresh,
  });
}
