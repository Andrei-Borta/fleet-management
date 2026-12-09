import { Component } from '@angular/core';

import { PageHeader } from '../../shared/page-header/page-header';

@Component({
  selector: 'app-users-page',
  imports: [PageHeader],
  template: `<app-page-header title="Users" />`,
})
export class UsersPage {}
