-- Ko žmonės ieškojo ir nerado: tik žodžiai ir kiekis per dieną, be jokio ryšio su žmogumi.
CREATE TABLE search_misses (
  day date NOT NULL DEFAULT current_date,
  term text NOT NULL CHECK (length(term) BETWEEN 3 AND 40),
  n int NOT NULL DEFAULT 1,
  PRIMARY KEY (day, term)
);
