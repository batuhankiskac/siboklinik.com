import styles from "./layout.module.css";

export default function AdminNotFound() {
  return (
    <section className={styles.errorBox}>
      <h1>Kayıt bulunamadı</h1>
      <p>Kayıt silinmiş veya adresi hatalı olabilir. Soldaki menüden devam edebilirsiniz.</p>
    </section>
  );
}
