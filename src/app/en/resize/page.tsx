import { ConvertPage, convertMetadata } from '@/app/convert/ConvertPage';

export const metadata = convertMetadata('en', 'resize');

export default function Page() {
  return <ConvertPage locale="en" tool="resize" />;
}
