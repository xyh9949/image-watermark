import { ConvertPage, convertMetadata } from '@/app/convert/ConvertPage';

export const metadata = convertMetadata('zh', 'resize');

export default function Page() {
  return <ConvertPage locale="zh" tool="resize" />;
}
