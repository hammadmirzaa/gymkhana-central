-- =============================================
-- Author:		<Author,,Name>
-- Create date: <Create Date,,>
-- Description:	<Description,,>
-- =============================================
CREATE PROCEDURE Dashboard_Recovery_Chart 
	AS
BEGIN
	SELECT
    Criteria,
    COUNT(memberId) AS Total,	
    SUM(Bal) AS Balance
FROM
    (
        SELECT
            memberId,
            payment_amount AS Bal,
            CASE
			WHEN payment_amount BETWEEN 1 AND 9999 THEN '1k'
			WHEN payment_amount BETWEEN 10000 AND 19999 THEN '20k'
                WHEN payment_amount >= 100000 THEN '>100k'
                WHEN payment_amount BETWEEN 80000 AND 99999 THEN '100k'
                WHEN payment_amount BETWEEN 50000 AND 79999 THEN '80k'
                WHEN payment_amount BETWEEN 20000 AND 49999 THEN '50k'
                
                
               
            END AS Criteria
        FROM
            payments
        WHERE
            payment_date = '09/18/2023'
    ) AS Subquery
GROUP BY
    Criteria
ORDER BY
    Criteria;

END
