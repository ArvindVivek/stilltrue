// The Atlaskit core icons the app uses. The icon files are CommonJS only, so in a production Vite build the default
// import arrives wrapped as `{ default: Icon }` and React fails with "Element type is invalid" (minified error #130).
// The kit's unwrapDefault (src/kit/ui/theme.ts) does the unwrap. Every screen imports its icons from here.
import { unwrapDefault } from '@kit/ui';
import AddModule from '@atlaskit/icon/core/add';
import ArrowLeftModule from '@atlaskit/icon/core/arrow-left';
import ArrowRightModule from '@atlaskit/icon/core/arrow-right';
import CheckCircleModule from '@atlaskit/icon/core/check-circle';
import ChevronDownModule from '@atlaskit/icon/core/chevron-down';
import DeleteModule from '@atlaskit/icon/core/delete';
import EditModule from '@atlaskit/icon/core/edit';
import PersonModule from '@atlaskit/icon/core/person';
import SearchModule from '@atlaskit/icon/core/search';
import StatusErrorModule from '@atlaskit/icon/core/status-error';
import StatusInformationModule from '@atlaskit/icon/core/status-information';
import StatusSuccessModule from '@atlaskit/icon/core/status-success';
import StatusWarningModule from '@atlaskit/icon/core/status-warning';

const unwrap = unwrapDefault;

export const AddIcon = unwrap(AddModule);
export const ArrowLeftIcon = unwrap(ArrowLeftModule);
export const ArrowRightIcon = unwrap(ArrowRightModule);
export const CheckCircleIcon = unwrap(CheckCircleModule);
export const ChevronDownIcon = unwrap(ChevronDownModule);
export const DeleteIcon = unwrap(DeleteModule);
export const EditIcon = unwrap(EditModule);
export const PersonIcon = unwrap(PersonModule);
export const SearchIcon = unwrap(SearchModule);
export const StatusErrorIcon = unwrap(StatusErrorModule);
export const StatusInformationIcon = unwrap(StatusInformationModule);
export const StatusSuccessIcon = unwrap(StatusSuccessModule);
export const StatusWarningIcon = unwrap(StatusWarningModule);
