import { Button, Result } from 'antd';
import { useNavigate } from 'react-router-dom';

export const NotFoundPage = () => {
  const navigate = useNavigate();
  return (
    <Result
      status="404"
      title="Страница не найдена"
      subTitle="Такого раздела в панели нет. Возможно, ссылка устарела или содержит опечатку."
      extra={
        <Button type="primary" onClick={() => navigate('/dashboard')}>
          На дашборд
        </Button>
      }
    />
  );
};

