// property page ki photo gallery
const main = document.getElementById('mainphoto');
document.querySelectorAll('.strip button').forEach((button) => button.addEventListener('click', () => {
  main.src = button.dataset.src;
  document.querySelector('.strip .on')?.classList.remove('on');
  button.classList.add('on');
}));
