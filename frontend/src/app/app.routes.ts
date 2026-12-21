import { Routes } from '@angular/router';
import { adminGuard } from './features/admin/application/admin.guard';

const cataloguePage = () =>
  import('./features/catalogue/presentation/catalogue-page/catalogue-page.component').then(
    (module) => module.CataloguePageComponent,
  );

export const routes: Routes = [
  {
    path: 'admin/login',
    loadComponent: () =>
      import('./features/admin/presentation/admin-login.component').then(
        (module) => module.AdminLoginComponent,
      ),
    title: 'Staff Sign-in | Woodview Butchery',
  },
  {
    path: 'admin',
    canActivateChild: [adminGuard],
    loadComponent: () =>
      import('./features/admin/presentation/admin-layout.component').then(
        (module) => module.AdminLayoutComponent,
      ),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'orders' },
      {
        path: 'orders',
        loadComponent: () =>
          import('./features/admin/presentation/orders-dashboard.component').then(
            (module) => module.OrdersDashboardComponent,
          ),
        title: 'Orders | Woodview Admin',
      },
      {
        path: 'orders/new',
        loadComponent: () =>
          import('./features/admin/presentation/admin-order-editor.component').then(
            (module) => module.AdminOrderEditorComponent,
          ),
      },
      {
        path: 'orders/:id/edit',
        loadComponent: () =>
          import('./features/admin/presentation/admin-order-editor.component').then(
            (module) => module.AdminOrderEditorComponent,
          ),
      },
      {
        path: 'products',
        loadComponent: () =>
          import('./features/admin/presentation/products-page.component').then(
            (module) => module.ProductsPageComponent,
          ),
        title: 'Products | Woodview Admin',
      },
      {
        path: 'products/new',
        loadComponent: () =>
          import('./features/admin/presentation/product-editor.component').then(
            (module) => module.ProductEditorComponent,
          ),
      },
      {
        path: 'products/:id/edit',
        loadComponent: () =>
          import('./features/admin/presentation/product-editor.component').then(
            (module) => module.ProductEditorComponent,
          ),
      },
      {
        path: 'specials',
        loadComponent: () =>
          import('./features/admin/presentation/specials-page.component').then(
            (module) => module.SpecialsPageComponent,
          ),
        title: 'Specials | Woodview Admin',
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./features/admin/presentation/settings-page.component').then(
            (module) => module.SettingsPageComponent,
          ),
        title: 'Settings | Woodview Admin',
      },
    ],
  },
  {
    path: '',
    loadComponent: () =>
      import('./features/catalogue/presentation/storefront-layout/storefront-layout.component').then(
        (module) => module.StorefrontLayoutComponent,
      ),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: cataloguePage,
        data: { section: 'home' },
        title: 'Woodview Butchery',
      },
      {
        path: 'fresh-meat',
        loadComponent: cataloguePage,
        data: { section: 'fresh-meat' },
        title: 'Fresh Meat | Woodview Butchery',
      },
      {
        path: 'cooked-meals',
        loadComponent: cataloguePage,
        data: { section: 'cooked-meals' },
        title: 'Cooked Meals | Woodview Butchery',
      },
      {
        path: 'braai-packs',
        loadComponent: cataloguePage,
        data: { section: 'braai-packs' },
        title: 'Braai Packs | Woodview Butchery',
      },
      {
        path: 'specials',
        loadComponent: cataloguePage,
        data: { section: 'specials' },
        title: 'Specials | Woodview Butchery',
      },
      {
        path: 'product/:slug',
        loadComponent: () =>
          import('./features/catalogue/presentation/product-page/product-page.component').then(
            (module) => module.ProductPageComponent,
          ),
      },
      {
        path: 'basket',
        loadComponent: () =>
          import('./features/basket/presentation/basket-page/basket-page.component').then(
            (module) => module.BasketPageComponent,
          ),
        title: 'Basket | Woodview Butchery',
      },
      {
        path: 'checkout',
        loadComponent: () =>
          import('./features/orders/presentation/checkout-page/checkout-page.component').then(
            (module) => module.CheckoutPageComponent,
          ),
        title: 'Checkout | Woodview Butchery',
      },
      {
        path: 'track/:token',
        loadComponent: () =>
          import('./features/orders/presentation/order-tracking/order-tracking.component').then(
            (module) => module.OrderTrackingComponent,
          ),
        title: 'Order Tracking | Woodview Butchery',
      },
      {
        path: 'contact',
        loadComponent: () =>
          import('./features/catalogue/presentation/contact-page/contact-page.component').then(
            (module) => module.ContactPageComponent,
          ),
        title: 'Contact | Woodview Butchery',
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
