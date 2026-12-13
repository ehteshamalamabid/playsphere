import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Brand from '../components/Brand.jsx';
import CategoryImage from '../components/CategoryImage.jsx';
import CategoryDescription from '../components/CategoryDescription.jsx';
import FeedbackMessage from '../components/FeedbackMessage.jsx';
import { getPublicCategories } from '../services/publicService.js';
import { getApiErrorMessage } from '../utils/apiErrors.js';
import { formatMoney } from '../utils/dashboardFormatters.js';

export default function PublicHomePage() {
  const [categories, setCategories] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getPublicCategories()
      .then((items) => {
        if (active) setCategories(items);
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError));
      });
    return () => { active = false; };
  }, []);

  return (
    <main className="public-site">
      <header className="public-header">
        <Link to="/" aria-label="PlaySphere home"><Brand /></Link>
        <nav aria-label="Visitor navigation">
          <Link to="/login">Sign in</Link>
          <Link className="button button--secondary button--small" to="/register">Create account</Link>
        </nav>
      </header>
      <section className="public-intro">
        <p className="eyebrow">Gaming café · Dhaka</p>
        <h1>Find your next game station.</h1>
        <p>Browse our station categories and prices, then check availability without an account.</p>
      </section>
      <section className="public-categories" aria-labelledby="public-categories-title">
        <div className="public-section-heading">
          <div>
            <h2 id="public-categories-title">Available categories</h2>
            <p>Choose a category to see its stations and reservation times.</p>
          </div>
        </div>
        {error && <FeedbackMessage message={error} />}
        {categories === null && !error && <p role="status">Loading categories…</p>}
        {categories?.length === 0 && (
          <div className="empty-state"><h3>No categories available</h3><p>Please check back later.</p></div>
        )}
        {categories?.length > 0 && (
          <div className="public-category-grid">
            {categories.map((category) => (
              <article className="public-category-card" key={category.id}>
                <CategoryImage category={category} />
                <div className="public-category-card__body">
                  <div>
                    <h3>{category.name}</h3>
                    <CategoryDescription description={category.description} />
                    <p className="public-category-price">{formatMoney(category.baseHourlyRate)} <span>/ hour</span></p>
                  </div>
                  <Link className="button" to={`/book?categoryId=${encodeURIComponent(category.id)}`}>
                    View availability
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      <footer className="public-footer">
        <span>PlaySphere · All reservation times use Asia/Dhaka.</span>
        <Link to="/book">Continue as a guest</Link>
      </footer>
    </main>
  );
}
