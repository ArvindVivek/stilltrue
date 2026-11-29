// The Atlaskit core icons the app uses. The icon files are CommonJS only, so in a production Vite build the default
// import arrives wrapped as `{ default: Icon }` and React fails with "Element type is invalid" (minified error #130).
// The vendored kit unwraps the same way (src/kit/ui/theme.ts unwrapDefault). Every screen imports its icons from here.
import AddModule from '@atlaskit/icon/core/add';
import ArrowLeftModule from '@atlaskit/icon/core/arrow-left';
import ArrowRightModule from '@atlaskit/icon/core/arrow-right';
import CheckCircleModule from '@atlaskit/icon/core/check-circle';
import DeleteModule from '@atlaskit/icon/core/delete';
import EditModule from '@atlaskit/icon/core/edit';
import StatusErrorModule from '@atlaskit/icon/core/status-error';
import StatusInformationModule from '@atlaskit/icon/core/status-information';
import StatusSuccessModule from '@atlaskit/icon/core/status-success';
import StatusWarningModule from '@atlaskit/icon/core/status-warning';

function unwrap<T>(m: T | { default: T }): T {
  return typeof m === 'object' && m !== null && 'default' in m ? (m as { default: T }).default : (m as T);
}

export const AddIcon = unwrap(AddModule);
export const ArrowLeftIcon = unwrap(ArrowLeftModule);
export const ArrowRightIcon = unwrap(ArrowRightModule);
export const CheckCircleIcon = unwrap(CheckCircleModule);
export const DeleteIcon = unwrap(DeleteModule);
export const EditIcon = unwrap(EditModule);
export const StatusErrorIcon = unwrap(StatusErrorModule);
export const StatusInformationIcon = unwrap(StatusInformationModule);
export const StatusSuccessIcon = unwrap(StatusSuccessModule);
export const StatusWarningIcon = unwrap(StatusWarningModule);
