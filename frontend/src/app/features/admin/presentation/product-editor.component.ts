import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  Preparation,
  Product,
  ProductCategory,
  ProductOption,
  PRODUCT_CATEGORIES,
} from '../../catalogue/domain/catalogue.models';
import { ADMIN_CATALOGUE_REPOSITORY, ProductDraft } from '../domain/admin-catalogue.repository';

function emptyProduct(): ProductDraft {
  return {
    slug: '',
    name: '',
    description: '',
    image_url: null,
    category: 'fresh-meat',
    unit: 'kg',
    price_cents: 0,
    quantity_presets: [250, 500, 1000],
    min_quantity: 250,
    max_quantity: 5000,
    quantity_increment: 250,
    custom_quantity: true,
    active: true,
    available: true,
    track_stock: false,
    stock_quantity: null,
    cooking_allowed: false,
    cooking_fee_cents: 0,
    cooking_minutes: 0,
    options: [],
  };
}

@Component({
  selector: 'wb-product-editor',
  imports: [FormsModule, RouterLink],
  templateUrl: './product-editor.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductEditorComponent implements OnInit {
  private readonly repository = inject(ADMIN_CATALOGUE_REPOSITORY);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly original = signal<Product | null>(null);
  protected readonly draft = signal<ProductDraft>(emptyProduct());
  protected readonly presets = signal('250, 500, 1000');
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly categories = PRODUCT_CATEGORIES;
  protected readonly preparations: Preparation[] = ['raw', 'braaied', 'meal'];
  async ngOnInit(): Promise<void> {
    try {
      const id = this.route.snapshot.paramMap.get('id');
      if (id) {
        const product = await this.repository.getProduct(id);
        this.original.set(product);
        const { id: _id, version: _version, ...draft } = product;
        this.draft.set(draft);
        this.presets.set(draft.quantity_presets.join(', '));
      }
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Unable to load product.');
    } finally {
      this.loading.set(false);
    }
  }
  protected patch(changes: Partial<ProductDraft>): void {
    this.draft.update((value) => ({ ...value, ...changes }));
  }
  protected toCents(value: number | null): number {
    return Math.round((value ?? 0) * 100);
  }
  protected setName(name: string): void {
    this.patch({
      name,
      ...(!this.original()
        ? {
            slug: name
              .toLowerCase()
              .trim()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, ''),
          }
        : {}),
    });
  }
  protected setCategory(category: ProductCategory): void {
    this.patch({
      category,
      ...(category === 'cooked-meals'
        ? {
            cooking_allowed: false,
            unit: 'item' as const,
            min_quantity: 1,
            max_quantity: 20,
            quantity_increment: 1,
          }
        : {}),
    });
    if (category === 'cooked-meals') this.presets.set('1, 2, 3');
  }
  protected addOption(): void {
    const option: ProductOption = {
      id: crypto.randomUUID(),
      label: '',
      preparations: [this.draft().category === 'cooked-meals' ? 'meal' : 'raw'],
      choices: [{ id: crypto.randomUUID(), label: '', price_cents: 0 }],
    };
    this.patch({ options: [...this.draft().options, option] });
  }
  protected updateOption(id: string, changes: Partial<ProductOption>): void {
    this.patch({
      options: this.draft().options.map((option) =>
        option.id === id ? { ...option, ...changes } : option,
      ),
    });
  }
  protected removeOption(id: string): void {
    this.patch({ options: this.draft().options.filter((option) => option.id !== id) });
  }
  protected togglePreparation(
    option: ProductOption,
    preparation: Preparation,
    checked: boolean,
  ): void {
    this.updateOption(option.id, {
      preparations: checked
        ? [...option.preparations, preparation]
        : option.preparations.filter((item) => item !== preparation),
    });
  }
  protected addChoice(option: ProductOption): void {
    this.updateOption(option.id, {
      choices: [...option.choices, { id: crypto.randomUUID(), label: '', price_cents: 0 }],
    });
  }
  protected updateChoice(
    option: ProductOption,
    id: string,
    changes: { label?: string; price_cents?: number },
  ): void {
    this.updateOption(option.id, {
      choices: option.choices.map((choice) =>
        choice.id === id ? { ...choice, ...changes } : choice,
      ),
    });
  }
  protected removeChoice(option: ProductOption, id: string): void {
    this.updateOption(option.id, { choices: option.choices.filter((choice) => choice.id !== id) });
  }
  protected async save(): Promise<void> {
    if (this.busy()) return;
    const draft = this.draft();
    const presets = this.presets()
      .split(',')
      .map((value) => Number(value.trim()));
    if (
      !draft.name.trim() ||
      !draft.slug.trim() ||
      !presets.length ||
      presets.some((value) => !Number.isInteger(value) || value <= 0)
    ) {
      this.error.set('Enter a product name, slug and valid positive quantity presets.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.repository.saveProduct(
        {
          ...draft,
          name: draft.name.trim(),
          image_url: draft.image_url?.trim() || null,
          quantity_presets: presets,
          stock_quantity: draft.track_stock ? (draft.stock_quantity ?? 0) : draft.stock_quantity,
        },
        this.original()?.id,
        this.original()?.version,
      );
      await this.router.navigateByUrl('/admin/products');
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Unable to save product.');
    } finally {
      this.busy.set(false);
    }
  }
}
